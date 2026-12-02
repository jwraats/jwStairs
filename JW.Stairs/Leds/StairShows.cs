using System.Drawing;

/// <summary>
/// Step-aware light shows. frontend/src/services/stairShows.js renders the same formulas in the
/// browser simulator, so a change here must be made there too.
/// </summary>
/// <remarks>
/// Each show colors one LED from its step (0 is the bottom), the step count, its position across the
/// step (0 is the left end, 1 the right end), its address, and the show time in seconds.
/// </remarks>
public static class StairShows
{
    /// <summary>Milliseconds to wait between frames, on top of the SPI transfer.</summary>
    public const int FrameDelayMs = 15;

    private delegate (double Red, double Green, double Blue) Effect(int step, int steps, double across, int led, double time);

    private static readonly Dictionary<string, Effect> Effects = new()
    {
        ["aurora"] = Aurora,
        ["fireworks"] = Fireworks,
        ["ocean"] = Ocean,
        ["equalizer"] = Equalizer,
        ["rainbow_stairs"] = RainbowStairs,
        ["starry_night"] = StarryNight,
    };

    /// <summary>The show names accepted by <c>/animation/{show}</c>.</summary>
    public static IReadOnlyCollection<string> Names => Effects.Keys;

    /// <summary>Returns whether <paramref name="show"/> is a stair show.</summary>
    public static bool Contains(string show) => Effects.ContainsKey(show);

    /// <summary>
    /// Returns the LEDs of each step from left to right. Without a usable layout the strip counts as one step.
    /// </summary>
    public static int[][] Rows(IReadOnlyList<LayoutStep?>? steps, int ledCount)
    {
        var usable = steps is { Count: > 0 } && steps.All(step => step is not null && step.LeftLed != step.RightLed &&
            step.LeftLed >= 0 && step.RightLed >= 0 && step.LeftLed < ledCount && step.RightLed < ledCount);
        IEnumerable<(int Left, int Right)> ranges = usable
            ? steps!.Select(step => (step!.LeftLed, step.RightLed))
            : [(0, ledCount - 1)];
        return ranges.Select(range =>
        {
            var direction = range.Right >= range.Left ? 1 : -1;
            return Enumerable.Range(0, Math.Abs(range.Right - range.Left) + 1)
                .Select(i => range.Left + i * direction).ToArray();
        }).ToArray();
    }

    /// <summary>Renders one frame of <paramref name="show"/> for each LED in <paramref name="rows"/>.</summary>
    public static void Render(string show, int[][] rows, double seconds, Action<int, Color> setPixel)
    {
        var effect = Effects[show];
        for (var step = 0; step < rows.Length; step++)
        {
            var leds = rows[step];
            var last = Math.Max(1, leds.Length - 1);
            for (var index = 0; index < leds.Length; index++)
            {
                var (red, green, blue) = effect(step, rows.Length, (double)index / last, leds[index], seconds);
                setPixel(leds[index], Color.FromArgb(0, ToByte(red), ToByte(green), ToByte(blue)));
            }
        }
    }

    private const double Tau = Math.PI * 2;

    // Steps sit about 0.15 step widths apart along the stairs, which keeps circles round on the treads.
    private const double StepSpacing = 0.15;

    private static (double, double, double) Aurora(int step, int steps, double across, int led, double time)
    {
        var x = across + step * 0.15;
        var curtain = 0.5 + 0.5 * Math.Sin(x * 6.3 + time * 0.7 + Math.Sin(time * 0.3 + step * 0.5) * 2);
        var band = 0.5 + 0.5 * Math.Sin(x * 2.1 - time * 0.4 + step * 0.35);
        var value = curtain * curtain * (0.3 + 0.7 * band) * 0.85;
        var hue = 0.36 + 0.42 * (0.5 + 0.5 * Math.Sin(time * 0.15 + step * 0.22 + across * 1.5));
        return Hsv(hue, 0.85, value);
    }

    private const double RocketEvery = 0.9;
    private const double RocketRise = 0.8;
    private const double BurstLife = 1.6;
    private const double BurstStepSpacing = 0.08;

    private static (double, double, double) Fireworks(int step, int steps, double across, int led, double time)
    {
        double red = 0, green = 0, blue = 0;
        var top = Math.Max(1, steps - 1);
        var newest = (int)Math.Floor(time / RocketEvery);
        for (var rocket = Math.Max(0, newest - 3); rocket <= newest; rocket++)
        {
            var age = time - rocket * RocketEvery;
            var column = 0.2 + 0.6 * Hash(rocket, 1);
            var target = (int)Math.Round(top * (0.45 + 0.55 * Hash(rocket, 2)), MidpointRounding.AwayFromZero);
            if (age < RocketRise)
            {
                // A warm spark climbs to its step and leaves a short fading trail.
                var height = target * age / RocketRise;
                var behind = height - step;
                if (behind >= -0.5 && behind < 2.5 && Math.Abs(across - column) < 0.025)
                {
                    var glow = behind < 0.5 ? 1 : 0.5 * (1 - (behind - 0.5) / 2);
                    red += glow;
                    green += glow * 0.75;
                    blue += glow * 0.35;
                }
                continue;
            }

            var burst = age - RocketRise;
            if (burst >= BurstLife)
                continue;
            var hue = Hash(rocket, 3);
            var life = burst / BurstLife;
            // Sparks race out fast and slow down. Steps are packed closer so a burst spans several steps.
            var radius = 0.45 * (1 - Math.Pow(1 - life, 2));
            var distance = Math.Sqrt(Square(across - column) + Square((step - target) * BurstStepSpacing));
            var ring = Math.Exp(-Square((distance - radius) / 0.06)) + (distance < radius ? 0.2 : 0);
            var fade = Math.Pow(1 - life, 1.5);
            var twinkle = 0.55 + 0.45 * Hash(led, (int)Math.Floor(time * 20));
            var flash = burst < 0.08 && step == target ? 0.6 * (1 - burst / 0.08) : 0;
            var (r, g, b) = Hsv(hue + distance * 0.6, 0.8, 1.3 * ring * fade * twinkle);
            red += r + flash;
            green += g + flash;
            blue += b + flash;
        }
        return (red, green, blue);
    }

    private static (double, double, double) Ocean(int step, int steps, double across, int led, double time)
    {
        var height = (double)step / Math.Max(1, steps - 1);
        // Crests move from the top step toward the bottom while bending across each tread.
        var swell = Math.Sin(Tau * (height * 1.5 + time * 0.35) + Math.Sin(across * 3 + time) * 0.6);
        var depth = (swell + 1) / 2;
        var foam = Square(Clamp01((swell - 0.8) / 0.2)) * (0.6 + 0.4 * Hash(led, (int)Math.Floor(time * 12)));
        return (
            0.02 * (1 - depth) + foam * 0.9,
            0.08 + 0.4 * depth + foam * 0.9,
            0.25 + 0.4 * depth + foam * 0.9);
    }

    private static (double, double, double) Equalizer(int step, int steps, double across, int led, double time)
    {
        // Each step is a bar that grows from the middle, with a shared kick on every beat at 120 BPM.
        var beat = Math.Exp(-Fract(time * 2) * 4);
        var wobble = Math.Abs(Math.Sin(time * (2 + Hash(step, 4) * 3) + Hash(step, 5) * 6));
        var level = Clamp01(0.1 + 0.55 * wobble * (0.65 + 0.35 * Math.Sin(time * 0.9 + step * 0.7)) + 0.35 * beat);
        var offset = Math.Abs(across - 0.5) * 2;
        if (Math.Abs(offset - level) < 0.035)
            return (0.9, 0.9, 0.9);
        if (offset > level)
            return (0, 0, 0);
        return Hsv(0.33 * (1 - offset), 1, 0.85);
    }

    private static (double, double, double) RainbowStairs(int step, int steps, double across, int led, double time)
    {
        // Every step holds one color while the colors climb, and a glint sweeps across each step in turn.
        var hue = Fract((step - time * 2) / Math.Max(steps, 7));
        var glintCenter = Fract(time * 0.6 - step * 0.06) * 1.6 - 0.3;
        var glint = Math.Exp(-Square((across - glintCenter) / 0.06));
        var (r, g, b) = Hsv(hue, 1, 0.7);
        return (r + glint * (1 - r), g + glint * (1 - g), b + glint * (1 - b));
    }

    private const double MeteorEvery = 4;
    private const double MeteorLife = 1.2;
    private const double MeteorDrop = 0.35;

    private static (double, double, double) StarryNight(int step, int steps, double across, int led, double time)
    {
        var height = (double)step / Math.Max(1, steps - 1);
        var red = 0.004;
        var green = 0.01 + 0.015 * (1 - height);
        var blue = 0.06 + 0.04 * (1 - height);
        if (Hash(led, 6) < 0.12)
        {
            var sparkle = Math.Pow(0.5 + 0.5 * Math.Sin(time * (1 + 2 * Hash(led, 7)) + Hash(led, 8) * Tau), 3);
            var warmth = Hash(led, 9);
            red += sparkle * (0.6 + 0.3 * warmth);
            green += sparkle * 0.7;
            blue += sparkle * (0.9 - 0.3 * warmth);
        }

        // A shooting star crosses the stairs diagonally from an upper step every few seconds.
        var meteor = (int)Math.Floor(time / MeteorEvery);
        var age = time - meteor * MeteorEvery;
        if (age < MeteorLife)
        {
            var direction = Hash(meteor, 10) < 0.5 ? -1 : 1;
            var progress = age / MeteorLife;
            var startAcross = direction > 0 ? 0.05 : 0.95;
            var headAcross = startAcross + direction * progress * 0.9;
            var headHeight = (steps - 1) * (1 - progress * MeteorDrop) * StepSpacing;
            // Measure along the trail behind the head: 0 at the head and 1 at the end of the tail.
            var dirX = direction * 0.9;
            var dirY = -(steps - 1) * MeteorDrop * StepSpacing;
            var length = Math.Sqrt(dirX * dirX + dirY * dirY);
            var dx = across - headAcross;
            var dy = step * StepSpacing - headHeight;
            var along = -(dx * dirX + dy * dirY) / length / 0.5;
            var aside = Math.Abs(dx * dirY - dy * dirX) / length;
            if (along >= -0.04 && along <= 1 && aside < 0.05)
            {
                var glow = 1.4 * Square(1 - Math.Max(0, along)) * (1 - progress * 0.4);
                red += glow;
                green += glow;
                blue += glow * 0.85;
            }
        }
        return (red, green, blue);
    }

    // Integer hash shared with the browser, so random sparks and stars land on the same LEDs.
    private static double Hash(int a, int b)
    {
        unchecked
        {
            var x = ((uint)a * 73856093u) ^ ((uint)b * 19349663u);
            x = ((x >> 16) ^ x) * 0x45d9f3bu;
            x = ((x >> 16) ^ x) * 0x45d9f3bu;
            return ((x >> 16) ^ x) / 4294967296.0;
        }
    }

    private static (double, double, double) Hsv(double hue, double saturation, double value)
    {
        var h = Fract(hue) * 6;
        var sector = (int)Math.Floor(h);
        var f = h - sector;
        var p = value * (1 - saturation);
        var q = value * (1 - saturation * f);
        var t = value * (1 - saturation * (1 - f));
        return sector switch
        {
            0 => (value, t, p),
            1 => (q, value, p),
            2 => (p, value, t),
            3 => (p, q, value),
            4 => (t, p, value),
            _ => (value, p, q),
        };
    }

    private static double Fract(double value) => value - Math.Floor(value);
    private static double Square(double value) => value * value;
    private static double Clamp01(double value) => Math.Clamp(value, 0, 1);
    private static int ToByte(double value) => (int)Math.Round(Clamp01(value) * 255, MidpointRounding.AwayFromZero);
}
