using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

internal sealed class ScenePlaybackCache : IDisposable
{
    // Measure the budget in cached frames and LEDs so very large shows do not stay in memory.
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = 250_000 });
    private readonly Lock _sync = new();
    private long _revision;

    public async Task<IReadOnlyList<ApiFrame>?> GetFramesAsync(
        LedDbContext db, string name, CancellationToken cancellationToken)
    {
        long revision;
        lock (_sync)
        {
            if (_cache.TryGetValue(name, out IReadOnlyList<ApiFrame>? cached))
                return cached;

            revision = _revision;
        }

        var frames = await db.Scenes.AsSingleQuery().Where(scene => scene.Name == name).OrderBy(scene => scene.Id)
            .Select(scene => scene.Frames.AsQueryable().OrderBy(frame => frame.OrderNr)
                .Select(SceneFrames.ProjectFrame).ToList())
            .FirstOrDefaultAsync(cancellationToken);

        if (frames is null)
            return null;

        lock (_sync)
        {
            // A read that overlapped a write must not repopulate the cache with old frames.
            if (revision == _revision)
            {
                _cache.Set(name, frames, new MemoryCacheEntryOptions
                {
                    SlidingExpiration = TimeSpan.FromMinutes(30),
                    Size = 1 + frames.Sum(frame => 1L + frame.Leds.Count)
                });
            }
        }

        return frames;
    }

    public void Invalidate()
    {
        lock (_sync)
        {
            _revision++;
            _cache.Clear();
        }
    }

    public void Dispose() => _cache.Dispose();
}
