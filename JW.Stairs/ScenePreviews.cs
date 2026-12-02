using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;

internal sealed class ScenePreviews(
    IServiceScopeFactory scopes, JWStairsSettings settings, ILogger<ScenePreviews> logger) : BackgroundService
{
    // Bump when rendering changes so stored previews are rebuilt on demand.
    private const int RendererVersion = 1;
    private readonly Channel<int> queue = Channel.CreateUnbounded<int>(new UnboundedChannelOptions { SingleReader = true });
    private readonly ConcurrentDictionary<int, byte> queued = new();
    private readonly SemaphoreSlim renderGate = new(1);

    public static Task EnsureTableAsync(LedDbContext db) => db.Database.ExecuteSqlRawAsync("""
        CREATE TABLE IF NOT EXISTS ScenePreviews (
            SceneId INTEGER PRIMARY KEY REFERENCES Scenes (Id) ON DELETE CASCADE,
            FrameCount INTEGER NOT NULL,
            LayoutRevision INTEGER NOT NULL,
            LedCount INTEGER NOT NULL,
            RendererVersion INTEGER NOT NULL,
            Gif BLOB NOT NULL
        )
        """);

    public void Enqueue(int sceneId)
    {
        if (queued.TryAdd(sceneId, 0))
            queue.Writer.TryWrite(sceneId);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var sceneId in queue.Reader.ReadAllAsync(stoppingToken))
        {
            queued.TryRemove(sceneId, out _);
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<LedDbContext>();
                await GetGifAsync(db, sceneId, stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(exception, "Could not render a GIF preview for scene {SceneId}", sceneId);
            }
        }
    }

    public async Task<byte[]?> GetGifAsync(LedDbContext db, int sceneId, CancellationToken token)
    {
        var cached = await ReadCachedAsync(db, sceneId, token);
        if (cached is not null)
            return cached;

        // Serialize rendering on the controller, including first visits to scenes from older databases.
        await renderGate.WaitAsync(token);
        try
        {
            while (true)
            {
                cached = await ReadCachedAsync(db, sceneId, token);
                if (cached is not null)
                    return cached;

                var frames = await SceneFrames.ForScene(db, sceneId).WithLeds().ToListAsync(token);
                if (frames.Count == 0)
                    return null;

                var layout = await LedLayouts.ReadAsync(db, token);
                var gif = ScenePreviewGif.Render(frames, layout?.Layout?.Steps, settings.LedCount, token);
                if (await StoreAsync(db, sceneId, frames.Count, layout?.Revision ?? 0L, gif, token) != 0)
                    return gif;

                // Frames or the layout changed during rendering. Read the latest committed version.
            }
        }
        finally
        {
            renderGate.Release();
        }
    }

    private Task<byte[]?> ReadCachedAsync(LedDbContext db, int sceneId, CancellationToken token) =>
        db.Database.SqlQuery<byte[]>($"""
            SELECT Gif AS Value FROM ScenePreviews
            WHERE SceneId = {sceneId} AND LedCount = {settings.LedCount} AND RendererVersion = {RendererVersion}
              AND FrameCount = (SELECT COUNT(*) FROM Frames WHERE SceneId = {sceneId})
              AND LayoutRevision = COALESCE((SELECT Revision FROM StairLayout WHERE Id = 1), 0)
            """).SingleOrDefaultAsync(token);

    // Saved frames can only be appended or deleted with their scene, so their count versions the animation.
    // These checks and the upsert run atomically without holding a SQLite transaction open while rendering.
    private Task<int> StoreAsync(LedDbContext db, int sceneId, int frameCount, long layoutRevision,
        byte[] gif, CancellationToken token) =>
        db.Database.ExecuteSqlAsync($"""
            INSERT INTO ScenePreviews (SceneId, FrameCount, LayoutRevision, LedCount, RendererVersion, Gif)
            SELECT Id, {frameCount}, {layoutRevision}, {settings.LedCount}, {RendererVersion}, {gif}
            FROM Scenes WHERE Id = {sceneId}
              AND {frameCount} = (SELECT COUNT(*) FROM Frames WHERE SceneId = {sceneId})
              AND {layoutRevision} = COALESCE((SELECT Revision FROM StairLayout WHERE Id = 1), 0)
            ON CONFLICT (SceneId) DO UPDATE SET FrameCount = excluded.FrameCount,
                LayoutRevision = excluded.LayoutRevision, LedCount = excluded.LedCount,
                RendererVersion = excluded.RendererVersion, Gif = excluded.Gif
            """, token);
}
