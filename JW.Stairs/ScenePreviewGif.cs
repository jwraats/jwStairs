using System.Drawing;
using System.Numerics;
using System.Text.Json;
using KGySoft.Drawing.Imaging;
using KGySoft.Drawing.Shapes;

internal static class ScenePreviewGif
{
    private static readonly Size ImageSize = new(416, 300);
    private static readonly Color32 Background = new(19, 20, 33);
    private static readonly Color32 TreadFace = new(67, 63, 88);
    private static readonly Color32 FrontFace = new(40, 37, 58);
    private static readonly Color32 Strip = new(96, 91, 120);
    // Match the simulator's linear LED to sRGB conversion in ledLight.js.
    private static readonly byte[] DisplayLevels = Enumerable.Range(0, 256).Select(level =>
    {
        var linear = level / 255.0;
        var srgb = linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.Pow(linear, 1 / 2.4) - 0.055;
        return (byte)Math.Round(srgb * 255);
    }).ToArray();
    private static readonly Lazy<LayoutStep?[]> ExampleSteps = new(() =>
    {
        using var resource = typeof(ScenePreviewGif).Assembly.GetManifestResourceStream("ExampleStaircase.json")!;
        return JsonSerializer.Deserialize<ApiLedLayout>(resource, new JsonSerializerOptions(JsonSerializerDefaults.Web))!.Steps!;
    });

    private const int MaxFrames = 96;
    private const int MaxDurationMs = 8000;

    public static byte[] Render(IReadOnlyList<ApiFrame> frames, LayoutStep?[]? steps, int ledCount,
        CancellationToken token)
    {
        using var backdrop = BitmapDataFactory.CreateBitmapData(ImageSize);
        var ledPoints = DrawStaircase(backdrop, steps ?? ExampleSteps.Value, ledCount, steps is null);
        using var canvas = BitmapDataFactory.CreateBitmapData(ImageSize);
        using var output = new MemoryStream();
        var palette = OptimizedPaletteQuantizer.Wu();

        using (var gif = new GifEncoder(output, ImageSize) { RepeatCount = 0 })
        {
            // At 2.4 MHz, each LED takes 72 SPI bits, followed by a 400 µs reset per frame.
            var transferMs = ledCount * 0.03 + 0.4;
            var durationMs = frames.Sum(frame => Math.Max(0, frame.WaitTillNextFrame) + transferMs);
            var speed = Math.Min(1, MaxDurationMs / durationMs);
            var sampleCount = Math.Min(frames.Count, MaxFrames);
            var pixels = new Color32[ledCount];
            var nextFrame = 0;
            var elapsedMs = 0.0;

            for (var sample = 0; sample < sampleCount; sample++)
            {
                token.ThrowIfCancellationRequested();
                var current = SampleIndex(sample, sampleCount, frames.Count);
                var next = sample + 1 == sampleCount ? frames.Count : SampleIndex(sample + 1, sampleCount, frames.Count);

                // Apply skipped frames too, since each frame may only update a few LEDs.
                while (nextFrame <= current)
                {
                    token.ThrowIfCancellationRequested();
                    ApplyFrame(frames[nextFrame++], pixels);
                }

                var startMs = elapsedMs;
                for (var i = current; i < next; i++)
                    elapsedMs += Math.Max(0, frames[i].WaitTillNextFrame) + transferMs;

                // GIF delays are in hundredths of a second. Browsers can clamp shorter delays.
                var delay = Math.Max(2, (int)Math.Round(elapsedMs * speed / 10) - (int)Math.Round(startMs * speed / 10));
                backdrop.CopyTo(canvas);
                DrawLights(canvas, ledPoints, pixels);
                using var indexed = canvas.Clone(KnownPixelFormat.Format8bppIndexed, palette);
                gif.AddImage(indexed, delay: delay);
            }
        }

        return output.ToArray();
    }

    private static int SampleIndex(int sample, int sampleCount, int frameCount) =>
        (int)((long)sample * (frameCount - 1) / Math.Max(1, sampleCount - 1));

    private static void ApplyFrame(ApiFrame frame, Color32[] pixels)
    {
        // The frame submission API stores a clear as explicit black RGB values.
        foreach (var led in frame.Leds)
        {
            if ((uint)led.LedNr >= (uint)pixels.Length)
                continue;

            pixels[led.LedNr] = new Color32(
                DisplayLevels[Math.Clamp(led.ColorRed, 0, 255)],
                DisplayLevels[Math.Clamp(led.ColorGreen, 0, 255)],
                DisplayLevels[Math.Clamp(led.ColorBlue, 0, 255)]);
        }
    }

    private static List<LedPoint> DrawStaircase(IReadWriteBitmapData canvas, LayoutStep?[] layout,
        int ledCount, bool scaleExample)
    {
        var steps = layout.OfType<LayoutStep>().ToArray();
        var treads = steps.Select((step, index) => MakeTread(step, steps.ElementAtOrDefault(index + 1),
            index == 0 ? null : steps[index - 1])).ToArray();
        var vertices = treads.SelectMany(tread => new[] { tread.Left, tread.Right, tread.BackLeft, tread.BackRight }).ToArray();
        var minX = vertices.Min(point => point.X);
        var maxX = vertices.Max(point => point.X);
        var minY = vertices.Min(point => point.Y);
        var maxY = vertices.Max(point => point.Y);
        var scale = Math.Min((ImageSize.Width - 48) / Math.Max(maxX - minX, 0.0001f),
            (ImageSize.Height - 48) / Math.Max(maxY - minY, 0.0001f));
        PointF Place(Vector3 point) => new(
            ImageSize.Width / 2f + (point.X - (minX + maxX) / 2) * scale,
            ImageSize.Height / 2f + (point.Y - (minY + maxY) / 2) * scale);

        canvas.Clear(Background);
        var ledPoints = new List<LedPoint>();
        var exampleLedCount = steps.Max(step => Math.Max(step.LeftLed, step.RightLed)) + 1;
        foreach (var tread in treads.OrderBy(tread => (tread.Left.Z + tread.Right.Z) / 2))
        {
            var left = Place(tread.Left);
            var right = Place(tread.Right);
            var backLeft = Place(tread.BackLeft);
            var backRight = Place(tread.BackRight);
            var frontLeft = new PointF(left.X, left.Y + 5);
            var frontRight = new PointF(right.X, right.Y + 5);
            canvas.FillPolygon(TreadFace, [left, right, backRight, backLeft]);
            canvas.FillPolygon(FrontFace, [left, right, frontRight, frontLeft]);
            canvas.DrawLine(Strip, Point.Round(left), Point.Round(right));

            var ascending = tread.Step.LeftLed < tread.Step.RightLed;
            var start = Math.Min(tread.Step.LeftLed, tread.Step.RightLed);
            var end = Math.Max(tread.Step.LeftLed, tread.Step.RightLed) + 1;
            if (scaleExample)
            {
                start = (int)((long)start * ledCount / exampleLedCount);
                end = (int)((long)end * ledCount / exampleLedCount);
            }

            var span = end - start;
            for (var address = start; address < end && address < ledCount; address++)
            {
                var progress = span == 1 ? 0.5f : (address - start) / (float)(span - 1);
                var fraction = ascending ? progress : 1 - progress;
                ledPoints.Add(new LedPoint(address, left.X + (right.X - left.X) * fraction,
                    left.Y + (right.Y - left.Y) * fraction + 2));
            }
        }

        return ledPoints;
    }

    private static Tread MakeTread(LayoutStep step, LayoutStep? next, LayoutStep? previous)
    {
        var left = ToVector(step.Left!);
        var right = ToVector(step.Right!);
        var along = right - left;
        var forward = new Vector3(-along.Y, along.X, 0) * 0.23f;
        if (previous is not null)
        {
            var delta = (left + right - ToVector(previous.Left!) - ToVector(previous.Right!)) / 2;
            if (delta.X != 0 || delta.Y != 0)
                forward = delta;
        }

        Vector3 Behind(Vector3 point, LayoutPoint? nextPoint)
        {
            var delta = nextPoint is null ? forward : ToVector(nextPoint) - point;
            if (delta.X == 0 && delta.Y == 0)
                delta = forward;

            return point + new Vector3(delta.X, delta.Y, 0) * 0.9f;
        }

        return new Tread(step, Project(left), Project(right),
            Project(Behind(left, next?.Left)), Project(Behind(right, next?.Right)));
    }

    private static Vector3 ToVector(LayoutPoint point) =>
        new((float)point.X!.Value, (float)point.Y!.Value, (float)point.Z!.Value);

    private static Vector3 Project(Vector3 point)
    {
        // The default camera of the 3D simulator, with a 20° orbit angle.
        const float sin = 0.34202f;
        const float cos = 0.93969f;
        var depth = point.X * sin - point.Y * cos;
        return new Vector3(point.X * cos + point.Y * sin, depth * 0.42f - point.Z * 0.908f,
            depth * 0.908f + point.Z * 0.42f);
    }

    private static void DrawLights(IReadWriteBitmapData canvas, List<LedPoint> points, Color32[] pixels)
    {
        foreach (var led in points)
        {
            var color = pixels[led.Address];
            if (color.R != 0 || color.G != 0 || color.B != 0)
                canvas.FillEllipse(new Color32(68, color.R, color.G, color.B), led.X - 3, led.Y - 3, 6, 6);
        }

        foreach (var led in points)
        {
            var color = pixels[led.Address];
            if (color.R != 0 || color.G != 0 || color.B != 0)
                canvas.FillEllipse(color, led.X - 1, led.Y - 1, 2, 2);
        }
    }

    private sealed record Tread(LayoutStep Step, Vector3 Left, Vector3 Right, Vector3 BackLeft, Vector3 BackRight);
    private readonly record struct LedPoint(int Address, float X, float Y);
}
