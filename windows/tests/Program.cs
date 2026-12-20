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
var multiline = """{"action":"type","text":"step(10)\nbackward(1)","reason":"调整","demo_summary":"夹住钥匙"}""";
Reject(() => Step.Parse(multiline, true));
var sim = Step.Parse(multiline, true, true);
Check(sim?.Text == "step(10)\nbackward(1)" && sim.Summary == "夹住钥匙");
Reject(() => Step.Parse("""{"action":"key","text":"tab","reason":"test"}""", true, true));
Reject(() => Step.Parse("""{"action":"shell","text":"exit","reason":"test"}""", true, true));
Check(Step.Parse(multiline, false, true) == null);
var refs = Enumerable.Range(0, 8).Select(i => ($"ref{i}", new byte[] { (byte)i })).ToList();
foreach (string path in new[] { "messages", "responses", "chat/completions" })
{
    var route = Agent.Endpoint("https://example.com/v1/" + path);
    Check(route.AbsolutePath == "/v1/" + path);
    var mock = new Vision(path);
    using var vision = new HttpClient(mock);
    async Task<string> Send(bool watch, bool follow, bool act) =>
        await Agent.Ask(route, "test", "model", "goal", watch ? new byte[] { 8 } : null,
            follow ? new() { "clicked" } : new(), act, CancellationToken.None, vision, "static guide", refs);
    Check(await Send(true, false, true) == "done" && mock.Pictures == 9 && mock.Control);
    Check(await Send(true, true, true) == "done" && mock.Pictures == 1 && mock.Control);
    Check(await Send(true, false, false) == "done" && mock.Pictures == 9 && !mock.Control);
    Check(await Send(false, false, false) == "done" && mock.Pictures == 0 && !mock.Control);
}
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

sealed class Vision(string path) : HttpMessageHandler
{
    public int Pictures;
    public bool Control;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        bool claude = path == "messages", responses = path == "responses";
        if (claude ? request.Headers.GetValues("x-api-key").Single() != "test" :
            request.Headers.Authorization?.Parameter != "test") throw new Exception("Auth");
        using var doc = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
        var root = doc.RootElement;
        var entries = root.GetProperty(responses ? "input" : "messages");
        var system = claude ? root.GetProperty("system") : responses ? root.GetProperty("instructions")
            : entries[0].GetProperty("content");
        Control = system.GetString()!.Contains("static guide");
        var content = entries[entries.GetArrayLength() - 1].GetProperty("content").EnumerateArray().ToArray();
        Pictures = content.Count(c => c.GetProperty("type").GetString() is "image_url" or "input_image" or "image");
        if (Pictures > 0)
        {
            var last = content.Last();
            var data = claude ? last.GetProperty("source").GetProperty("data") :
                responses ? last.GetProperty("image_url") : last.GetProperty("image_url").GetProperty("url");
            if (!data.GetString()!.EndsWith("CA==")) throw new Exception("Live frame must come last");
        }
        return new HttpResponseMessage(System.Net.HttpStatusCode.OK)
        {
            Content = new StringContent(path switch
            {
                "messages" => """{"content":[{"type":"text","text":"done"}]}""",
                "responses" => """{"output":[{"type":"message","content":[{"type":"output_text","text":"done"}]}]}""",
                _ => """{"choices":[{"message":{"content":"done"}}]}"""
            })
        };
    }
}
