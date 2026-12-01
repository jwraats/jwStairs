using Iot.Device.Ws28xx;

internal sealed class AnimationPlayer(Animations effects, ILogger<AnimationPlayer> logger) : IAsyncDisposable
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private CancellationTokenSource? _playbackCancellation;
    private Task _playback = Task.CompletedTask;

    public async Task StartAsync(Func<Animations, CancellationToken, Task> play, ColorOrder order,
        bool clearFirst, CancellationToken requestCancellation)
    {
        await _gate.WaitAsync(requestCancellation);
        try
        {
            await StopAsync();

            _playbackCancellation = new CancellationTokenSource();
            var token = _playbackCancellation.Token;
            _playback = Task.Run(async () =>
            {
                try
                {
                    token.ThrowIfCancellationRequested();
                    effects.SetColorOrder(order);
                    if (clearFirst)
                        effects.SwitchOffLeds();
                    await play(effects, token);
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested)
                {
                }
                catch (Exception exception)
                {
                    logger.LogError(exception, "LED playback failed");
                }
            });
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task StopAsync()
    {
        if (_playbackCancellation is null)
            return;

        _playbackCancellation.Cancel();
        await _playback;
        _playbackCancellation.Dispose();
        _playbackCancellation = null;
    }

    public async ValueTask DisposeAsync()
    {
        // The web host drains requests before the player and SPI device are disposed.
        await StopAsync();
        _gate.Dispose();
    }
}
