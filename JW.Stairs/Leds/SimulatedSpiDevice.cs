using System.Device.Spi;

namespace Iot.Device.Ws28xx;

internal sealed class SimulatedSpiDevice(SpiConnectionSettings settings) : SpiDevice
{
    public override SpiConnectionSettings ConnectionSettings { get; } = settings;

    public override void Read(Span<byte> buffer) => buffer.Clear();

    public override void Write(ReadOnlySpan<byte> buffer)
    {
    }

    public override void TransferFullDuplex(ReadOnlySpan<byte> writeBuffer, Span<byte> readBuffer)
        => readBuffer.Clear();
}
