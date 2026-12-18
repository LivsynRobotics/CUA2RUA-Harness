using LivsynDive;
using System.Text.Json;

int checks = 0;
void Check(bool ok)
{
    if (!ok) throw new Exception($"Failed at check {checks + 1}");
    checks++;
}
void Reject(Action a)
{
    try { a(); }
    catch (Exception e) when (e is ArgumentException or InvalidDataException or JsonException)
    { checks++; return; }
    throw new Exception("Unsafe input accepted");
}
foreach (string op in new[] { "click", "doubleClick", "scrollUp", "scrollDown" })
{
    var json = JsonSerializer.Serialize(new { action = op, x = 0, y = 1000, reason = "test" });
    Check(Step.Parse(json, true) == new Step(op, "test", 0, 1000));
    Check(Step.Parse(json, false) == null);
}
Check(Step.Parse("done", true) == null);
Check(Step.Parse("""{"action":"type","text":"灵生","reason":"test"}""", true)?.Text == "灵生");
Check(Step.Parse("""{"action":"key","text":"tab","reason":"test"}""", true)?.Text == "tab");
foreach (string x in new[] { "1001", "-1", "false", "null", "10.1", "\"1\"" })
    Reject(() => Step.Parse("{\"action\":\"click\",\"x\":" + x + ",\"y\":0,\"reason\":\"test\"}", true));
Reject(() => Step.Parse("""{"action":"key","text":"F4","reason":"test"}""", true));
Reject(() => Step.Parse("""{"action":"type","text":"a\nb","reason":"test"}""", true));
Reject(() => Step.Parse("""{"action":"shell","text":"test","reason":"test"}""", true));
Reject(() => Step.Parse("{", true));
Check(Step.Pixel(1000, 1920) == 1919 && Step.Pixel(0, 1) == 0);
Reject(() => Agent.Endpoint("http://example.com/v1"));
Reject(() => Agent.Endpoint("https://user:password@example.com"));
Reject(() => Agent.Endpoint("https://example.com/?key=a"));
var uri = Agent.Endpoint("http://127.0.0.1:1234/v1/");
Check(uri.AbsolutePath == "/v1/chat/completions");
using var client = new HttpClient(new Mock());
foreach (bool see in new[] { false, true })
{
    var result = await Agent.Ask(uri, "test", "model", "goal", see ? new byte[] { 1, 2 } : null,
        new(), false, CancellationToken.None, client);
    Check(result == (see ? "image" : "text"));
}
try
{
    await Agent.Ask(uri, "test", "model", "goal", null, new(), false, new CancellationToken(true), client);
    throw new Exception("Cancellation failed");
}
catch (OperationCanceledException) { checks++; }
Console.WriteLine($"PASS: {checks} Windows agent checks");

sealed class Mock : HttpMessageHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        if (request.Headers.Authorization?.Parameter != "test") throw new Exception("Auth");
        using var doc = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
        var content = doc.RootElement.GetProperty("messages")[1].GetProperty("content");
        string answer = content.GetArrayLength() == 1 ? "text" : "image";
        if (answer == "image" && content[1].GetProperty("image_url").GetProperty("url").GetString() != "data:image/jpeg;base64,AQI=")
            throw new Exception("Encoding");
        return new HttpResponseMessage(System.Net.HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new { choices = new[] { new { message = new { content = answer } } } }))
        };
    }
}
