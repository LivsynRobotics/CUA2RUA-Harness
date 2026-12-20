using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using Windows.Media.Editing;
using Windows.Storage;

namespace LivsynDive;

internal static class Teaching
{
    public static byte[] Jpeg(Image source, int limit)
    {
        double scale = Math.Min(1, (double)limit / Math.Max(source.Width, source.Height));
        using var image = new Bitmap(Math.Max(1, (int)(source.Width * scale)), Math.Max(1, (int)(source.Height * scale)));
        using (var g = Graphics.FromImage(image))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(source, 0, 0, image.Width, image.Height);
        }
        using var output = new MemoryStream();
        image.Save(output, ImageFormat.Jpeg);
        return output.ToArray();
    }

    public static async Task<byte[][]> Decode(string file, bool video)
    {
        if (!video)
        {
            using var photo = Image.FromFile(file);
            return new[] { Jpeg(photo, 960) };
        }
        var clip = await MediaClip.CreateFromFileAsync(await StorageFile.GetFileFromPathAsync(file));
        var movie = new MediaComposition();
        movie.Clips.Add(clip);
        var frames = new byte[6][];
        for (int i = 0; i < frames.Length; i++)
        {
            var at = TimeSpan.FromTicks(movie.Duration.Ticks * (2 * i + 1) / 12);
            using var thumb = await movie.GetThumbnailAsync(at, 0, 0, VideoFramePrecision.NearestFrame);
            using var stream = thumb.AsStreamForRead();
            using var image = Image.FromStream(stream);
            frames[i] = Jpeg(image, 640);
        }
        return frames;
    }
}
