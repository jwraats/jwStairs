// Licensed to the .NET Foundation under one or more agreements.
// The .NET Foundation licenses this file to you under the MIT license.

using System.Drawing;
using Iot.Device.Ws28xx;

/// <summary>
/// This type defines several animation examples.
/// </summary>
public class Animations
{
    private ColorOrder _colorOrder = ColorOrder.RGB;
    private readonly int _ledCount;
    private readonly Ws28xx _ledStrip;

    /// <summary>
    /// Initializes a new instance of the <see cref="Animations"/> class.
    /// </summary>
    /// <param name="ledStrip">The led strip.</param>
    /// <param name="ledCount">The led count.</param>
    public Animations(Ws28xx ledStrip, int ledCount)
    {
        _ledStrip = ledStrip;
        _ledCount = ledCount;
    }

    /// <summary>
    /// Gets or sets a value indicating whether the attached strips supports a separate white LED (warmwhite/coldwhite).
    /// </summary>
    /// <value>
    ///   <c>true</c> if [supports separate white]; otherwise, <c>false</c>.
    /// </value>
    public virtual bool SupportsSeparateWhite { get; set; } = false;

    /// <summary>
    /// Wipes the selected color.
    /// </summary>
    /// <param name="color">The color.</param>
    /// <param name="token">The playback cancellation token.</param>
    /// <param name="percentage">Playback speed as a percentage.</param>
    public async Task ColorWipeAsync(Color color, CancellationToken token, int percentage = 100)
    {
        var delay = Math.Max(1, ScaleDelay(25, percentage));
        var img = _ledStrip.Image;
        for (var i = 0; i < _ledCount; i++)
        {
            token.ThrowIfCancellationRequested();
            img.SetPixel(i, 0, color, _colorOrder);
            _ledStrip.Update();
            await Task.Delay(delay, token);
        }
    }

    /// <summary>
    /// RGB is normal so if you want to replace the Red value to the Green you can Change to GRB, But if you want to change the Red channel to Blue You shouold do GBR
    /// </summary>
    /// <param name="colorOrder">The colorOrder change Red to Green for example by GRB for example.</param>
    public void SetColorOrder(ColorOrder colorOrder){
        _colorOrder = colorOrder;
    }

    /// <summary>
    /// Play the scene of Frames
    /// </summary>
    /// <param name="frames">List of frames that will play.</param>
    /// <param name="token">The playback cancellation token.</param>
    /// <param name="percentage">How fast does it need to play 100% is normal less then 100 is slow.. faster is 100+</param>
    /// <param name="repeat">Loop until the cancellation token is cancelled.</param>
    public async Task PlaySceneAsync(IReadOnlyList<ApiFrame> frames, CancellationToken token, int percentage = 100, bool repeat = false)
    {
        if (frames.Count == 0)
            return;

        var img = _ledStrip.Image;
        do
        {
            var hasDelay = false;
            foreach (var frame in frames)
            {
                token.ThrowIfCancellationRequested();
                foreach (var led in frame.Leds)
                {
                    // Data saved with a larger strip may reference pixels outside the current strip.
                    if (led.LedNr < 0 || led.LedNr >= _ledCount)
                        continue;

                    var color = Color.FromArgb(Math.Clamp(led.ColorAlpha, 0, 255),
                        Math.Clamp(led.ColorRed, 0, 255), Math.Clamp(led.ColorGreen, 0, 255),
                        Math.Clamp(led.ColorBlue, 0, 255));
                    img.SetPixel(led.LedNr, 0, color, _colorOrder);
                }
                _ledStrip.Update();

                var delay = ScaleDelay(frame.WaitTillNextFrame, percentage);
                if (delay > 0)
                {
                    hasDelay = true;
                    await Task.Delay(delay, token);
                }
            }

            if (repeat && !hasDelay)
                await Task.Delay(1, token);
        } while (repeat);

        token.ThrowIfCancellationRequested();
        SwitchOffLeds();
    }

    /// <summary>
    /// Filters the color in regards of the .
    /// </summary>
    /// <param name="source">The source.</param>
    /// <returns></returns>
    public Color FilterColor(Color source)
    {
        return SupportsSeparateWhite ? Color.FromArgb(0, source.R, source.G, source.B) : source;
    }

    /// <summary>
    /// Animation similar to "Knight Rider".
    /// </summary>
    /// <param name="token">The token.</param>
    /// <param name="percentage">Normal speed is 100%, twice as fast 200% etc..</param>
    public async Task KnightRiderAsync(CancellationToken token, int percentage = 100)
    {
        if (percentage < 1)
            return;

        var delay = Math.Max(1, ScaleDelay(10, percentage));

        var img = _ledStrip.Image;
        var downDirection = false;

        var beamLength = 15;

        var index = 0;
        while (!token.IsCancellationRequested)
        {
            img.Clear();

            if (downDirection)
            {
                for (int i = 0; i <= beamLength; i++)
                {
                    if (index + i < _ledCount && index + i >= 0)
                    {
                        var colorValue = (beamLength - i) * (255 / (beamLength + 1));

                        img.SetPixel(index + i, 0, Color.FromArgb(0, colorValue, 0, 0), this._colorOrder);
                    }
                }

                index--;
                if (index < -beamLength)
                {
                    downDirection = false;
                    index = 0;
                }
            }
            else
            {
                for (int i = beamLength - 1; i >= 0; i--)
                {
                    if (index - i >= 0 && index - i < _ledCount)
                    {
                        var colorValue = (beamLength - i) * (255 / (beamLength + 1));
                        img.SetPixel(index - i, 0, Color.FromArgb(0, colorValue, 0, 0), this._colorOrder);
                    }
                }

                index++;
                if (index - beamLength >= _ledCount)
                {
                    downDirection = true;
                    index = _ledCount - 1;
                }
            }

            _ledStrip.Update();
            await Task.Delay(delay, token);
        }
    }

    /// <summary>
    /// Rainbows the specified count.
    /// </summary>
    /// <param name="token">The token.</param>
    /// <param name="percentage">Playback speed as a percentage.</param>
    public async Task RainbowAsync(CancellationToken token, int percentage = 100)
    {
        var delay = Math.Max(1, ScaleDelay(25, percentage));
        RawPixelContainer img = _ledStrip.Image;
        while (!token.IsCancellationRequested)
        {
            for (var i = 0; i < 255; i++)
            {
                token.ThrowIfCancellationRequested();

                for (var j = 0; j < _ledCount; j++)
                {
                    img.SetPixel(j, 0, Wheel((i + j) & 255), this._colorOrder);
                }

                _ledStrip.Update();
                await Task.Delay(delay, token);
            }
        }
    }

    /// <summary>
    /// Sets the color of the entire strip.
    /// </summary>
    /// <param name="color">The color.</param>
    /// <param name="count">The count.</param>
    public void SetColor(Color color, int count)
    {
        RawPixelContainer img = _ledStrip.Image;
        for (var i = 0; i < count; i++)
        {
            img.SetPixel(i, 0, color, this._colorOrder);
        }

        _ledStrip.Update();
    }

    /// <summary>
    /// Sets the white value using a percentag.
    /// </summary>
    /// <param name="colorPercentage">The color percentage.</param>
    /// <param name="separateWhite">if set to <c>true</c> [separate white].</param>
    public void SetWhiteValue(float colorPercentage, bool separateWhite = false)
    {
        var color = Color.FromArgb(separateWhite ? (int)(255 * colorPercentage) : 0, !separateWhite ? (int)(255 * colorPercentage) : 0, !separateWhite ? (int)(255 * colorPercentage) : 0, !separateWhite ? (int)(255 * colorPercentage) : 0);
        SetColor(color, _ledCount);
    }

    /// <summary>
    /// Switches the LEDs off.
    /// </summary>
    public void SwitchOffLeds()
    {
        var img = _ledStrip.Image;
        img.Clear();
        _ledStrip.Update();
    }

    /// <summary>
    /// Theatre Chase animation.
    /// </summary>
    /// <param name="color">The color.</param>
    /// <param name="blankColor">Color of the blank.</param>
    /// <param name="token">The token.</param>
    /// <param name="percentage">Playback speed as a percentage.</param>
    public async Task TheatreChaseAsync(Color color, Color blankColor, CancellationToken token, int percentage = 100)
    {
        var delay = Math.Max(1, ScaleDelay(25, percentage));
        RawPixelContainer img = _ledStrip.Image;
        while (!token.IsCancellationRequested)
        {
            for (var j = 0; j < 3; j++)
            {
                token.ThrowIfCancellationRequested();
                for (var k = 0; k < _ledCount; k++)
                {
                    img.SetPixel(k, 0, k % 3 == j ? color : blankColor, _colorOrder);
                }

                _ledStrip.Update();
                await Task.Delay(delay, token);
            }
        }
    }

    /// <summary>
    /// Plays a step-aware stair show until the token is cancelled.
    /// </summary>
    /// <param name="show">A name from <see cref="StairShows.Names"/>.</param>
    /// <param name="rows">The LED addresses of each step from left to right, bottom step first.</param>
    /// <param name="token">The playback cancellation token.</param>
    /// <param name="percentage">Playback speed as a percentage.</param>
    public async Task StairShowAsync(string show, int[][] rows, CancellationToken token, int percentage = 100)
    {
        var img = _ledStrip.Image;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (!token.IsCancellationRequested)
        {
            var seconds = clock.Elapsed.TotalSeconds * percentage / 100;
            StairShows.Render(show, rows, seconds, (led, color) =>
            {
                if (led < _ledCount)
                    img.SetPixel(led, 0, color, _colorOrder);
            });
            _ledStrip.Update();
            await Task.Delay(StairShows.FrameDelayMs, token);
        }
    }

    private static int ScaleDelay(int milliseconds, int percentage) =>
        (int)Math.Clamp(milliseconds * 100L / percentage, 0, int.MaxValue);

    private static Color Wheel(int position)
    {
        if (position < 85)
        {
            return Color.FromArgb(0, position * 3, 255 - position * 3, 0);
        }
        else if (position < 170)
        {
            position -= 85;
            return Color.FromArgb(0, 255 - position * 3, 0, position * 3);
        }
        else
        {
            position -= 170;
            return Color.FromArgb(0, 0, position * 3, 255 - position * 3);
        }
    }
}
