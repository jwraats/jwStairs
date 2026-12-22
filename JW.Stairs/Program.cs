using Microsoft.EntityFrameworkCore;
using System.Device.Spi;
using System.Drawing;
using Iot.Device.Ws28xx;
using System.Reflection;
using Microsoft.OpenApi;

var builder = WebApplication.CreateBuilder(args);
// Add services to the container.
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "JW Stairs LED Controller",
        Version = "v1",
        Description = "REST API for controlling WS2812B LED strips on a smart staircase. "
            + "Manage scenes with animation frames, play built-in effects, or create custom light shows. "
            + "The staircase has 710 LEDs across 14 steps (LED indices 0–709)."
    });

    var xmlFilename = $"{Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFilename);
    if (File.Exists(xmlPath))
        options.IncludeXmlComments(xmlPath);
});
var jwStairsSettings = new JWStairsSettings();
builder.Configuration.GetSection("JWStairs").Bind(jwStairsSettings);
builder.Services.AddSingleton(jwStairsSettings);
builder.Services.AddSingleton<ScenePlaybackCache>();
builder.Services.AddSingleton<ScenePreviews>();
builder.Services.AddHostedService<ScenePreviews>(services => services.GetRequiredService<ScenePreviews>());

// The bundled UI and Vite proxy are same-origin. A separate UI must be explicitly trusted.
var allowedOrigins = builder.Configuration.GetSection("AllowedCorsOrigins").Get<string[]>() ?? [];
if (allowedOrigins.Any(origin => !Uri.TryCreate(origin, UriKind.Absolute, out var uri)
    || uri.Scheme is not ("http" or "https")
    || !origin.Equals(uri.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase)
    || uri.UserInfo.Length != 0))
    throw new InvalidOperationException("AllowedCorsOrigins must contain HTTP(S) origins without paths or trailing slashes.");

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy => policy.WithOrigins(allowedOrigins)
        .WithMethods("GET", "POST", "PUT", "DELETE")
        .WithHeaders("Content-Type"));
});

builder.Services.AddDbContextPool<LedDbContext>(options =>
    options.UseSqlite("Data Source=ledTemp.db;Foreign Keys=True"));
var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<LedDbContext>();
    await db.Database.EnsureCreatedAsync();
    await LedLayouts.EnsureTableAsync(db);
    await ScenePreviews.EnsureTableAsync(db);
}

app.Use(async (context, next) =>
{
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers.ContentSecurityPolicy = "frame-ancestors 'none'";
    await next(context);
});

// Serve static files from wwwroot (for production frontend)
if (app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists)
{
    app.Use(async (context, next) =>
    {
        var request = context.Request;
        // The Vue routes and scene API share these URLs. Browser navigation requests HTML.
        if ((HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method)) &&
            request.Path.StartsWithSegments("/scenes", out var rest) &&
            (!rest.HasValue || rest == "/" || int.TryParse(rest.Value.AsSpan(1).TrimEnd('/'), out _)))
        {
            context.Response.Headers.Append("Vary", "Accept");
            if (request.GetTypedHeaders().Accept.Any(mediaType =>
                mediaType.Quality != 0 && mediaType.MediaType.Equals("text/html", StringComparison.OrdinalIgnoreCase)))
            {
                request.Path = "/index.html";
            }
        }

        await next(context);
    });
}
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRouting();
app.UseCors();

// CORS only governs reading responses. Reject foreign browser requests before they
// change data or start playback, including the existing GET used by automations.
app.Use(async (context, next) =>
{
    var request = context.Request;
    if (request.Path.StartsWithSegments("/animation") ||
        !(HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method)))
    {
        context.Response.Headers.CacheControl = "no-store";
        if (!IsTrustedRequest(request, allowedOrigins))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
    }
    await next(context);
});

app.UseSwagger(); // Serves the Swagger JSON
app.UseSwaggerUI(options =>
{
    // Serve the Swagger UI at the /docs endpoint
    options.SwaggerEndpoint("/swagger/v1/swagger.json", "Remote Stairs");
    options.RoutePrefix = "docs"; // Set the Swagger UI at this route
});

SpiConnectionSettings settings = new(0, 0)
{
    ClockFrequency = 2_400_000,
    Mode = SpiMode.Mode0,
    DataBitLength = 8
};

using SpiDevice spi = jwStairsSettings.SimulateSpi
    ? new SimulatedSpiDevice(settings)
    : SpiDevice.Create(settings);
var ledCount = jwStairsSettings.LedCount;
await using var player = new AnimationPlayer(new Animations(new Ws2812b(spi, ledCount), ledCount),
    app.Services.GetRequiredService<ILogger<AnimationPlayer>>());

app.MapGet("/api/led-layout", async (LedDbContext db, CancellationToken token) =>
{
    var layout = await LedLayouts.ReadAsync(db, token);
    return layout is null ? Results.NoContent() : Results.Ok(layout);
})
    .WithTags("LED Layout")
    .WithSummary("Read the controller's saved staircase positions")
    .Produces<ControllerLedLayout>()
    .Produces(StatusCodes.Status204NoContent);

app.MapPut("/api/led-layout", (LedDbContext db, ControllerLedLayout layout, CancellationToken token) =>
    LedLayouts.SaveAsync(db, layout, ledCount, token))
    .WithTags("LED Layout")
    .WithSummary("Save endpoint coordinates using the current layout revision")
    .Produces<ControllerLedLayout>()
    .Produces(StatusCodes.Status400BadRequest)
    .Produces(StatusCodes.Status409Conflict);

app.MapGet("/scenes", async (LedDbContext db, CancellationToken token) =>
    await db.Scenes.Select(s => new ApiScene { Id = s.Id, Name = s.Name }).ToListAsync(token))
    .WithName("GetScenes")
    .WithTags("Scenes")
    .WithSummary("Get all scenes")
    .WithDescription("Returns a list of all saved scenes. Each scene can contain multiple animation frames.")
    .Produces<List<ApiScene>>(StatusCodes.Status200OK);

app.MapGet("/scenes/{id}", async (LedDbContext db, int id, CancellationToken token) =>
{
    var item = await db.Scenes.Where(s => s.Id == id)
        .Select(s => new ApiScene { Id = s.Id, Name = s.Name }).FirstOrDefaultAsync(token);
    return item is null ? Results.NotFound() : Results.Ok(item);
})
    .WithName("GetScene")
    .WithTags("Scenes")
    .WithSummary("Get a scene by ID")
    .WithDescription("Returns a single scene by its unique identifier.")
    .Produces<ApiScene>(StatusCodes.Status200OK)
    .ProducesProblem(StatusCodes.Status404NotFound);

app.MapPost("/scenes", async (LedDbContext db, ScenePlaybackCache playbackCache, ApiScene apiItem, CancellationToken token) =>
{
    if (string.IsNullOrWhiteSpace(apiItem.Name) || apiItem.Name.Length > 128)
        return Results.BadRequest("Supply a nonblank scene name of at most 128 characters.");

    Scene item = new Scene()
    {
        Name = apiItem.Name
    };
    db.Scenes.Add(item);
    await db.SaveChangesAsync(token);
    playbackCache.Invalidate();
    apiItem.Id = item.Id;
    return Results.Created($"/scenes/{item.Id}", apiItem);
})
    .WithName("CreateScene")
    .WithTags("Scenes")
    .WithSummary("Create a new scene")
    .WithDescription("Creates a new scene with the given name. The scene ID is auto-generated. After creation, add frames to it using the Frames endpoints.")
    .Produces<ApiScene>(StatusCodes.Status201Created);

app.MapPost("/scenes/{sceneId}/frame", async (ScenePlaybackCache playbackCache, ScenePreviews previews, LedDbContext db, int sceneId, ApiFrame apiItem, CancellationToken token) =>
{
    var error = await SceneFrames.InsertAsync(db, sceneId, [apiItem], ledCount, playbackCache, previews, token);
    return error ?? Results.Created($"/scenes/{sceneId}/frames/{apiItem.OrderNr}", apiItem);
})
    .WithName("AddFrame")
    .WithTags("Frames")
    .WithSummary("Add a single frame to a scene")
    .WithDescription("Adds one animation frame to the specified scene. Each frame defines LED colors and timing. "
        + "The orderNr must be unique within the scene. Send leds as null to clear the strip in this frame.")
    .Produces<ApiFrame>(StatusCodes.Status201Created)
    .ProducesProblem(StatusCodes.Status400BadRequest)
    .ProducesProblem(StatusCodes.Status404NotFound);

app.MapPost("/scenes/{sceneId}/frames", async (ScenePlaybackCache playbackCache, ScenePreviews previews, LedDbContext db, int sceneId, List<ApiFrame> apiItems, CancellationToken token) =>
{
    var error = await SceneFrames.InsertAsync(db, sceneId, apiItems, ledCount, playbackCache, previews, token);
    return error ?? Results.Created($"/scenes/{sceneId}/frames", null);
})
    .WithName("AddFrames")
    .WithTags("Frames")
    .WithSummary("Add multiple frames to a scene")
    .WithDescription("Adds multiple animation frames to the specified scene in a single request. "
        + "Each frame's orderNr must be unique within the scene. The batch is saved only if all frames are valid.")
    .Produces(StatusCodes.Status201Created)
    .ProducesProblem(StatusCodes.Status400BadRequest)
    .ProducesProblem(StatusCodes.Status404NotFound);

app.MapGet("/scenes/{sceneId:int}/preview.gif", async (LedDbContext db, ScenePreviews previews, int sceneId,
    HttpContext context, CancellationToken token) =>
{
    var gif = await previews.GetGifAsync(db, sceneId, token);
    context.Response.Headers.CacheControl = "no-cache";
    return gif is null ? Results.NotFound() : Results.File(gif, "image/gif");
})
    .WithTags("Scenes")
    .WithSummary("Get the animated staircase preview for a saved scene")
    .Produces(StatusCodes.Status200OK, contentType: "image/gif")
    .Produces(StatusCodes.Status404NotFound);

app.MapGet("/scenes/{sceneId}/frames", async (LedDbContext db, int sceneId, CancellationToken token) =>
    await SceneFrames.ForScene(db, sceneId).WithLeds().ToListAsync(token))
    .WithName("GetFrames")
    .WithTags("Frames")
    .WithSummary("Get all frames for a scene")
    .WithDescription("Returns all animation frames for the specified scene, ordered by orderNr. Each frame includes its LED color data.")
    .Produces<List<ApiFrame>>(StatusCodes.Status200OK);

app.MapGet("/scenes/{sceneId}/frames/preview", async (LedDbContext db, int sceneId, CancellationToken token) =>
    await SceneFrames.ForScene(db, sceneId).WithPreview().ToListAsync(token))
    .WithName("GetFramePreviews")
    .WithTags("Frames")
    .WithSummary("Preview frames for a scene")
    .WithDescription("Returns each frame's total LED count and up to its first 10 LEDs, ordered by orderNr.")
    .Produces<List<FramePreview>>(StatusCodes.Status200OK);

app.MapGet("/scenes/{sceneId}/frames/{orderNr}", async (LedDbContext db, int sceneId, int orderNr, CancellationToken token) =>
{
    var item = await SceneFrames.ForScene(db, sceneId).Where(frame => frame.OrderNr == orderNr)
        .WithLeds().FirstOrDefaultAsync(token);
    return item is null ? Results.NotFound() : Results.Ok(item);
})
    .WithName("GetFrame")
    .WithTags("Frames")
    .WithSummary("Get a specific frame by order number")
    .WithDescription("Returns a single frame from the specified scene, identified by its orderNr.")
    .Produces<ApiFrame>(StatusCodes.Status200OK)
    .ProducesProblem(StatusCodes.Status404NotFound);

app.MapPut("/scenes/{id}", async (LedDbContext db, ScenePlaybackCache playbackCache, int id, ApiScene apiItem, CancellationToken token) =>
{
    if (string.IsNullOrWhiteSpace(apiItem.Name) || apiItem.Name.Length > 128)
        return Results.BadRequest("Supply a nonblank scene name of at most 128 characters.");

    var updated = await db.Scenes.Where(s => s.Id == id)
        .ExecuteUpdateAsync(setters => setters.SetProperty(s => s.Name, apiItem.Name), token);
    if (updated == 0) return Results.NotFound();
    playbackCache.Invalidate();
    return Results.NoContent();
})
    .WithName("UpdateScene")
    .WithTags("Scenes")
    .WithSummary("Update a scene")
    .WithDescription("Updates the name of an existing scene.")
    .Produces(StatusCodes.Status204NoContent)
    .ProducesProblem(StatusCodes.Status404NotFound);

app.MapDelete("/scenes/{id}", async (LedDbContext db, ScenePlaybackCache playbackCache, int id, CancellationToken token) =>
{
    var deleted = await db.Scenes.Where(s => s.Id == id).ExecuteDeleteAsync(token);
    if (deleted == 0) return Results.NotFound();
    playbackCache.Invalidate();
    return Results.Ok();
})
    .WithName("DeleteScene")
    .WithTags("Scenes")
    .WithSummary("Delete a scene")
    .WithDescription("Permanently deletes a scene and all its associated frames and LED data.")
    .Produces(StatusCodes.Status200OK)
    .ProducesProblem(StatusCodes.Status404NotFound);

app.MapGet("/shows", async (LedDbContext db, CancellationToken token) =>
{
    var shows = new List<string>(){
        "knightrider",
        "knightrider_green",
        "knightrider_blue",
        "theatrechase",
        "rainbow",
        "colorwipe",
        "color"
    };
    shows.AddRange(StairShows.Names);
    shows.AddRange(await db.Scenes.Select(s => s.Name).ToListAsync(token));
    return shows;
})
    .WithName("GetShows")
    .WithTags("Shows")
    .WithSummary("List all available shows")
    .WithDescription("Returns a list of all available animations, including built-in effects (knightrider, rainbow, etc.) and custom saved scenes.")
    .Produces<List<string>>(StatusCodes.Status200OK);

// !! ========= Animations ========= !!
app.MapGet("/animation/{show}", async (ScenePlaybackCache playbackCache, LedDbContext db, CancellationToken token,
    string show, string? color, string? blankColor, int percentage = 100, bool repeat = false,
    ColorOrder colorOrder = ColorOrder.RGB) =>
{
    if (percentage < 1)
        return Results.BadRequest("Percentage must be 1 or greater.");

    Func<Animations, CancellationToken, Task> play;
    switch (show)
    {
        case "knightrider":
        case "knightrider_green":
        case "knightrider_blue":
            colorOrder = show switch
            {
                "knightrider_green" => ColorOrder.GRB,
                "knightrider_blue" => ColorOrder.BGR,
                _ => ColorOrder.RGB
            };
            play = (effects, playbackToken) => effects.KnightRiderAsync(playbackToken, percentage);
            break;
        case "theatrechase":
            if (!TryParseColor(color, out var chaseColor) || !TryParseColor(blankColor, out var chaseBlankColor))
                return Results.BadRequest("Theatre chase requires valid color and blankColor values.");
            play = (effects, playbackToken) =>
                effects.TheatreChaseAsync(chaseColor, chaseBlankColor, playbackToken, percentage);
            break;
        case "rainbow":
            play = (effects, playbackToken) => effects.RainbowAsync(playbackToken, percentage);
            break;
        case "colorwipe":
            if (!TryParseColor(color, out var wipeColor))
                return Results.BadRequest("Color wipe requires a valid color value.");
            play = (effects, playbackToken) => effects.ColorWipeAsync(wipeColor, playbackToken, percentage);
            break;
        case "color":
            if (!TryParseColor(color, out var solidColor))
                return Results.BadRequest("Solid color requires a valid color value.");
            play = (effects, _) =>
            {
                effects.SetColor(solidColor, ledCount);
                return Task.CompletedTask;
            };
            break;
        case var _ when StairShows.Contains(show):
            var layout = await LedLayouts.ReadAsync(db, token);
            var rows = StairShows.Rows(layout?.Layout?.Steps, ledCount);
            play = (effects, playbackToken) => effects.StairShowAsync(show, rows, playbackToken, percentage);
            break;
        default:
            var frames = await playbackCache.GetFramesAsync(db, show, token);
            if (frames is null) return Results.NotFound();
            play = (effects, playbackToken) => effects.PlaySceneAsync(frames, playbackToken, percentage, repeat);
            break;
    }

    await player.StartAsync(play, colorOrder, clearFirst: show != "color", token);
    return Results.Ok();
})
    .WithName("PlayAnimation")
    .WithTags("Animations")
    .WithSummary("Play an animation or scene")
    .WithDescription("Plays a built-in animation or a custom saved scene on the LED strip. "
        + "Any currently running animation is stopped first.\n\n"
        + "**Built-in animations:** knightrider, knightrider_green, knightrider_blue, theatrechase, rainbow, colorwipe, color\n\n"
        + "**Stair shows:** aurora, fireworks, ocean, equalizer, rainbow_stairs, starry_night. They use the step layout saved under /api/led-layout.\n\n"
        + "**Parameters:**\n"
        + "- **show**: Animation name or custom scene name\n"
        + "- **color**: Hex color without # (e.g. `FF0000` for red). Required for: theatrechase, colorwipe, color\n"
        + "- **blankColor**: Secondary hex color without #. Required for: theatrechase\n"
        + "- **percentage**: Speed control (1-100+). 100 = normal speed, 50 = half speed, 200 = double speed\n"
        + "- **repeat**: Loop a saved scene until another animation is started\n"
        + "- **colorOrder**: LED color channel order (RGB, RBG, GRB, GBR, BRG, BGR). Default: RGB")
    .Produces(StatusCodes.Status200OK)
    .ProducesProblem(StatusCodes.Status400BadRequest)
    .ProducesProblem(StatusCodes.Status404NotFound);

// Fallback route for SPA - serve index.html for unmatched routes
app.MapFallbackToFile("index.html");

await app.RunAsync();

static bool IsTrustedRequest(HttpRequest request, string[] allowedOrigins)
{
    var origin = request.Headers.Origin.ToString();
    if (origin.Length == 0)
    {
        // Image loads and navigations may omit Origin, even when crossing sites.
        if (Uri.TryCreate(request.Headers.Referer.ToString(), UriKind.Absolute, out var referer))
            origin = referer.GetLeftPart(UriPartial.Authority);
        else
            return request.Headers["Sec-Fetch-Site"].ToString() is "" or "same-origin" or "none";
    }

    return origin.Equals($"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase)
        || allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase);
}

static bool TryParseColor(string? value, out Color color)
{
    color = default;
    if (value is null || value.Length is not (3 or 6) || !value.All(Uri.IsHexDigit))
        return false;
    color = ColorTranslator.FromHtml($"#{value}");
    return true;
}
