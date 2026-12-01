/// <summary>
/// Represents a single animation frame within a scene. Each frame defines LED states and timing.
/// </summary>
public class ApiFrame
{
    /// <summary>
    /// The sequence number of this frame within the scene. Must be unique per scene.
    /// </summary>
    /// <example>0</example>
    public int OrderNr { get; set; }

    /// <summary>
    /// Milliseconds to wait after applying this frame. Use 0 for an immediate transition.
    /// </summary>
    /// <example>100</example>
    public int WaitTillNextFrame { get; set; }

    /// <summary>
    /// LEDs to update in this frame. An empty or omitted list leaves the current colors in place.
    /// Send null to turn off all LEDs in this frame.
    /// </summary>
    public List<ApiLed> Leds { get; set; } = [];
}
