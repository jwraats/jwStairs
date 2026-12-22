using System.Linq.Expressions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

internal static class SceneFrames
{
    private const int PreviewLedCount = 10;
    private const int MaxBatchFrames = 1024;
    private const int MaxBatchLeds = 250_000;
    private const int SqliteUniqueConstraint = 2067;
    private const int SqliteForeignKeyConstraint = 787;

    private static readonly Expression<Func<Led, ApiLed>> ProjectLed = led => new ApiLed
    {
        LedNr = led.LedNr,
        ColorRed = led.ColorRed,
        ColorGreen = led.ColorGreen,
        ColorBlue = led.ColorBlue,
        ColorAlpha = led.ColorAlpha
    };

    internal static readonly Expression<Func<Frame, ApiFrame>> ProjectFrame = frame => new ApiFrame
    {
        OrderNr = frame.OrderNr,
        WaitTillNextFrame = frame.WaitTillNextFrame,
        Leds = frame.Leds.AsQueryable().OrderBy(led => led.Id).Select(ProjectLed).ToList()
    };

    public static IQueryable<Frame> ForScene(LedDbContext db, int sceneId) =>
        db.Frames.Where(frame => frame.SceneId == sceneId).OrderBy(frame => frame.OrderNr);

    public static IQueryable<ApiFrame> WithLeds(this IQueryable<Frame> frames) => frames.Select(ProjectFrame);

    public static IQueryable<FramePreview> WithPreview(this IQueryable<Frame> frames) =>
        frames.Select(frame => new FramePreview
        {
            OrderNr = frame.OrderNr,
            WaitTillNextFrame = frame.WaitTillNextFrame,
            LedCount = frame.Leds.Count,
            Leds = frame.Leds.AsQueryable().OrderBy(led => led.Id).Take(PreviewLedCount)
                .Select(ProjectLed).ToList()
        });

    public static async Task<IResult?> InsertAsync(
        LedDbContext db, int sceneId, IReadOnlyList<ApiFrame> frames, int ledCount,
        ScenePlaybackCache playbackCache, ScenePreviews previews, CancellationToken cancellationToken)
    {
        if (!await db.Scenes.AnyAsync(scene => scene.Id == sceneId, cancellationToken))
            return Results.NotFound();

        // A tiny JSON null expands to a full strip of black LEDs. Check the total
        // before allocating any of those rows or starting a database transaction.
        if (frames.Count > MaxBatchFrames)
            return Results.BadRequest($"Send at most {MaxBatchFrames} frames per request.");
        if (frames.Sum(frame => (long)(frame?.Leds?.Count ?? ledCount)) > MaxBatchLeds)
            return Results.BadRequest($"Send at most {MaxBatchLeds} LED updates per request, including clears.");

        var orders = new HashSet<int>();
        foreach (var frame in frames)
        {
            if (frame is null)
                return Results.BadRequest("Each frame must be an object.");
            if (!orders.Add(frame.OrderNr))
                return DuplicateOrder(sceneId, frame.OrderNr);
            if (frame.WaitTillNextFrame < 0)
                return Results.BadRequest("WaitTillNextFrame must be zero or greater.");

            if (frame.Leds is null)
            {
                frame.Leds = new List<ApiLed>(ledCount);
                for (var ledNr = 0; ledNr < ledCount; ledNr++)
                    frame.Leds.Add(new ApiLed { LedNr = ledNr });
            }

            foreach (var led in frame.Leds)
            {
                if (led is null)
                    return Results.BadRequest("Each LED must be an object.");
                if (led.LedNr < 0 || led.LedNr >= ledCount)
                    return Results.BadRequest($"LedNr must be between 0 and {ledCount - 1}.");
                if (led.ColorRed is < 0 or > 255 || led.ColorGreen is < 0 or > 255 ||
                    led.ColorBlue is < 0 or > 255 || led.ColorAlpha is < 0 or > 255)
                    return Results.BadRequest("LED color values must be between 0 and 255.");
            }
        }

        if (orders.Count == 0)
            return null;

        var duplicate = await db.Frames
            .Where(frame => frame.SceneId == sceneId && orders.Contains(frame.OrderNr))
            .Select(frame => (int?)frame.OrderNr)
            .FirstOrDefaultAsync(cancellationToken);
        if (duplicate is int orderNr)
            return DuplicateOrder(sceneId, orderNr);

        var frameItems = frames.Select(frame => new Frame
        {
            SceneId = sceneId,
            OrderNr = frame.OrderNr,
            WaitTillNextFrame = frame.WaitTillNextFrame
        }).ToArray();

        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            db.Frames.AddRange(frameItems);
            await db.SaveChangesAsync(cancellationToken);
            InsertLeds((SqliteConnection)db.Database.GetDbConnection(),
                (SqliteTransaction)transaction.GetDbTransaction(), frameItems, frames, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqliteException
            { SqliteExtendedErrorCode: SqliteUniqueConstraint } && exception.Entries.FirstOrDefault()?.Entity is Frame frame)
        {
            // A concurrent request inserted this order after the lookup.
            return DuplicateOrder(sceneId, frame.OrderNr);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqliteException
            { SqliteExtendedErrorCode: SqliteForeignKeyConstraint })
        {
            // The scene was deleted after the lookup.
            return Results.NotFound();
        }

        playbackCache.Invalidate();
        previews.Enqueue(sceneId);
        return null;
    }

    private static void InsertLeds(SqliteConnection connection, SqliteTransaction transaction,
        IReadOnlyList<Frame> frameItems, IReadOnlyList<ApiFrame> frames, CancellationToken cancellationToken)
    {
        // Reuse a prepared statement and avoid tracking or retrieving generated IDs for LED rows.
        using var insert = connection.CreateCommand();
        insert.Transaction = transaction;
        insert.CommandText = """
            INSERT INTO Leds (FrameId, LedNr, ColorRed, ColorGreen, ColorBlue, ColorAlpha)
            VALUES ($frameId, $ledNr, $red, $green, $blue, $alpha)
            """;
        var frameId = insert.Parameters.Add("$frameId", SqliteType.Integer);
        var ledNr = insert.Parameters.Add("$ledNr", SqliteType.Integer);
        var red = insert.Parameters.Add("$red", SqliteType.Integer);
        var green = insert.Parameters.Add("$green", SqliteType.Integer);
        var blue = insert.Parameters.Add("$blue", SqliteType.Integer);
        var alpha = insert.Parameters.Add("$alpha", SqliteType.Integer);
        insert.Prepare();

        for (var i = 0; i < frames.Count; i++)
        {
            frameId.Value = frameItems[i].Id;
            foreach (var led in frames[i].Leds)
            {
                cancellationToken.ThrowIfCancellationRequested();
                ledNr.Value = led.LedNr;
                red.Value = led.ColorRed;
                green.Value = led.ColorGreen;
                blue.Value = led.ColorBlue;
                alpha.Value = led.ColorAlpha;
                insert.ExecuteNonQuery();
            }
        }
    }

    private static IResult DuplicateOrder(int sceneId, int orderNr) =>
        Results.BadRequest($"Scene {sceneId} already has a ordernr {orderNr}!");
}

public class FramePreview : ApiFrame
{
    public int LedCount { get; set; }
}
