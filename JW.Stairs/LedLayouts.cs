using System.Text.Json;
using Microsoft.EntityFrameworkCore;

public sealed record LayoutPoint(double? X, double? Y, double? Z);
public sealed record LayoutStep(int Step, int LeftLed, int RightLed, LayoutPoint? Left, LayoutPoint? Right, bool Verified);
public sealed record LayoutCoordinateSystem(string? Unit);
public sealed record ApiLedLayout(int Version, LayoutCoordinateSystem? CoordinateSystem, LayoutStep?[]? Steps);
public sealed record ControllerLedLayout(long Revision, ApiLedLayout? Layout);

internal static class LedLayouts
{
    private const string RelativeUnit = "bottom_step_led_span";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static Task EnsureTableAsync(LedDbContext db) => db.Database.ExecuteSqlRawAsync("""
        CREATE TABLE IF NOT EXISTS StairLayout (
            Id INTEGER PRIMARY KEY CHECK (Id = 1),
            Revision INTEGER NOT NULL,
            LayoutJson TEXT NOT NULL
        )
        """);

    public static async Task<ControllerLedLayout?> ReadAsync(LedDbContext db, CancellationToken token)
    {
        var stored = await db.Database.SqlQueryRaw<StoredLayout>("SELECT Revision, LayoutJson FROM StairLayout WHERE Id = 1")
            .SingleOrDefaultAsync(token);
        return stored is null ? null : new ControllerLedLayout(stored.Revision,
            JsonSerializer.Deserialize<ApiLedLayout>(stored.LayoutJson, JsonOptions));
    }

    public static async Task<IResult> SaveAsync(LedDbContext db, ControllerLedLayout request, int ledCount,
        CancellationToken token)
    {
        if (request.Revision < 0 || request.Revision == long.MaxValue)
            return Results.BadRequest("Supply the current layout revision, or zero to save the first layout.");

        var error = Validate(request.Layout, ledCount);
        if (error is not null)
            return Results.BadRequest(error);

        var json = JsonSerializer.Serialize(request.Layout, JsonOptions);
        var revision = request.Revision + 1;
        var changed = request.Revision == 0
            ? await db.Database.ExecuteSqlAsync($"""
                INSERT INTO StairLayout (Id, Revision, LayoutJson) VALUES (1, {revision}, {json})
                ON CONFLICT (Id) DO NOTHING
                """, token)
            : await db.Database.ExecuteSqlAsync($"""
                UPDATE StairLayout SET Revision = {revision}, LayoutJson = {json}
                WHERE Id = 1 AND Revision = {request.Revision}
                """, token);

        return changed == 0
            ? Results.Conflict("The controller layout changed. Load the saved positions before saving again.")
            : Results.Ok(new ControllerLedLayout(revision, request.Layout));
    }

    private static string? Validate(ApiLedLayout? layout, int ledCount)
    {
        var unit = layout?.CoordinateSystem?.Unit;
        if (layout is not { Version: 1, Steps.Length: > 0 } || unit is not ("cm" or RelativeUnit))
            return "Provide a version 1 layout with steps and units of cm or bottom-step LED spans.";

        var ranges = new List<(int Start, int End)>(layout.Steps.Length);
        for (var index = 0; index < layout.Steps.Length; index++)
        {
            var step = layout.Steps[index];
            var number = index + 1;
            if (step is null || step.Step != number || step.LeftLed == step.RightLed ||
                step.LeftLed < 0 || step.RightLed < 0 || step.LeftLed >= ledCount || step.RightLed >= ledCount)
                return $"Step {number} needs two distinct LED addresses within the configured strip.";

            if (!IsValidPoint(step.Left) || !IsValidPoint(step.Right) || step.Left == step.Right)
                return $"Step {number} needs two distinct, finite XYZ endpoints.";

            if (index == 0)
            {
                if (step.Left != new LayoutPoint(0, 0, 0))
                    return "The left endpoint of step 1 must be at the origin.";

                var (x, y, z) = step.Right!;
                var span = Math.Sqrt(x!.Value * x.Value + y!.Value * y.Value + z!.Value * z.Value);
                if (unit == RelativeUnit && Math.Abs(span - 1) > 0.001)
                    return "The first step of a relative layout must span one unit.";
            }

            ranges.Add((Math.Min(step.LeftLed, step.RightLed), Math.Max(step.LeftLed, step.RightLed)));
        }

        var next = 0;
        foreach (var (start, end) in ranges.OrderBy(range => range.Start))
        {
            if (start != next)
                return "The step ranges must cover each address without gaps or overlaps, starting at LED 0.";
            next = end + 1;
        }

        return null;
    }

    private static bool IsValidPoint(LayoutPoint? point) => point is not null &&
        IsCoordinate(point.X) && IsCoordinate(point.Y) && IsCoordinate(point.Z);

    private static bool IsCoordinate(double? value) => value is double axis && double.IsFinite(axis) && Math.Abs(axis) <= 100000;

    private sealed class StoredLayout
    {
        public long Revision { get; set; }
        public string LayoutJson { get; set; } = "";
    }
}
