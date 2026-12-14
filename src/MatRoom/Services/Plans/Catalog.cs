using System.Text.Json;
using MatRoom.Localization;

namespace MatRoom.Services.Plans;

/// <summary>
/// The allow-lists of a plan: the kinds of rooms, floor coverings, openings and the furniture of the catalog with their usual sizes. The one source for the server's check
/// (<see cref="PlanContent"/>), the instruction of the AI and the editor (<see cref="ClientJson"/>: the labels in the language of the page). The 2D symbols and the 3D shapes
/// of a kind are drawn by the editor (<c>wwwroot/js/plan/symbols2d.js</c>, <c>furniture3d.js</c>); an unknown kind is drawn as a box there.
/// </summary>
public static class Catalog
{
    /// <summary>A piece of furniture: its kind, its group, the usual width × depth × height (cm), the usual colour, the height above the floor (a wall cabinet) and whether it may stand in the AI's answers.</summary>
    public sealed record ItemKind(string Kind, string Group, int Width, int Depth, int Height, string Color, int Elevation = 0);

    public sealed record Flooring(string Id, string Color);

    /// <summary>A finish of a wall face: its id, its usual colour, its group, and whether choosing it brings its own colour (brick is red, wood is wood) instead of keeping the colour of the wall.</summary>
    public sealed record WallFinish(string Id, string Color, string Group, bool OwnColor = false);

    public static readonly IReadOnlyList<string> RoomTypes =
        ["living", "kitchen", "dining", "bedroom", "kids", "bathroom", "wc", "hallway", "office", "storage", "utility", "balcony", "garage", "other"];

    public static readonly IReadOnlyList<string> OpeningTypes = ["door", "doubleDoor", "slidingDoor", "opening", "window", "windowFloor"];

    public static bool IsDoor(string type) => type is "door" or "doubleDoor" or "slidingDoor" or "opening";

    public static readonly IReadOnlyList<Flooring> Floorings =
    [
        new("oak", "#c8a67a"),
        new("walnut", "#7a5539"),
        new("ash", "#e2cfae"),
        new("smokedOak", "#6b5442"),
        new("herringbone", "#b8895a"),
        new("tilesLight", "#e9e6e1"),
        new("tilesDark", "#5d6066"),
        new("stone", "#b9b4ab"),
        new("marble", "#ecebe7"),
        new("terrazzo", "#e3ddd3"),
        new("concrete", "#a9a9a6"),
        new("carpet", "#9aa3a8"),
        new("vinyl", "#d6cbbb"),
        new("oakWhite", "#e3d6c1"),
        new("laminateGrey", "#a59d93"),
        new("chevron", "#b48a5e"),
        new("parquetSquare", "#c09a6c"),
        new("tilesLarge", "#d8d4cc"),
        new("tilesHex", "#e8e4de"),
        new("tilesCement", "#e6dfd2"),
        new("tilesCheck", "#ecebe7"),
        new("slate", "#4d5157"),
        new("cork", "#b88c5a"),
        new("sisal", "#c7b28b"),
        new("epoxy", "#cfcdc8"),
    ];

    public static readonly IReadOnlyList<string> FinishGroups = ["paint", "wallpaper", "masonry", "cladding"];

    public static readonly IReadOnlyList<WallFinish> WallFinishes =
    [
        new("paint", "#f3f0ea", "paint"),
        new("plaster", "#ece7df", "paint"),
        new("limewash", "#e6ddd0", "paint"),
        new("wallpaperStripes", "#e7ddd0", "wallpaper"),
        new("wallpaperDamask", "#e9e2d6", "wallpaper"),
        new("wallpaperFloral", "#f1ebe1", "wallpaper"),
        new("wallpaperGeometric", "#e4e8e6", "wallpaper"),
        new("wallpaperLinen", "#e6dfd3", "wallpaper"),
        new("wallpaperLeaves", "#e3e6dc", "wallpaper"),
        new("wallpaperArtDeco", "#24343a", "wallpaper"),
        new("brick", "#a4553b", "masonry", OwnColor: true),
        new("brickWhite", "#f0ede8", "masonry", OwnColor: true),
        new("stoneWall", "#a39a8c", "masonry", OwnColor: true),
        new("concreteWall", "#b3b1ad", "masonry", OwnColor: true),
        new("marbleWall", "#ecebe7", "masonry", OwnColor: true),
        new("woodPanel", "#c8a67a", "cladding", OwnColor: true),
        new("woodSlats", "#a8794c", "cladding", OwnColor: true),
        new("wainscoting", "#e9e6df", "cladding"),
        new("tilesSquare", "#f4f4f2", "cladding"),
        new("tilesSubway", "#f6f6f4", "cladding"),
        new("tilesZellige", "#4f7f7a", "cladding", OwnColor: true),
    ];

    public static bool IsWallFinish(string? id) => WallFinishes.Any(f => f.Id == id);

    public static readonly IReadOnlyList<string> Groups = ["living", "dining", "bedroom", "kitchen", "bathroom", "office", "hallway", "outdoor", "decor", "structure"];

    public static readonly IReadOnlyList<ItemKind> Items =
    [
        // living
        new("sofa", "living", 220, 95, 82, "#8b8f97"),
        new("sofaCorner", "living", 280, 200, 82, "#9a9187"),
        new("armchair", "living", 85, 85, 85, "#b07a52"),
        new("coffeeTable", "living", 110, 60, 42, "#c8a67a"),
        new("sideTable", "living", 45, 45, 55, "#2f3033"),
        new("tvUnit", "living", 180, 42, 50, "#e8e4dc"),
        new("tv", "living", 145, 8, 85, "#1d1d1f", 55),
        new("bookshelf", "living", 100, 35, 200, "#e8e4dc"),
        new("sideboard", "living", 180, 45, 80, "#7a5539"),
        new("fireplace", "living", 120, 45, 110, "#d9d5ce"),
        new("piano", "living", 150, 60, 125, "#1d1d1f"),
        new("pouf", "living", 55, 55, 42, "#b9a68e"),
        new("beanBag", "living", 90, 90, 70, "#7d8a96"),
        new("loungeChair", "living", 82, 88, 95, "#4a3a30"),
        new("chaiseLongue", "living", 170, 75, 80, "#a9a49c"),
        new("consoleTable", "living", 120, 35, 80, "#7a5539"),
        new("displayCabinet", "living", 90, 42, 190, "#e8e4dc"),
        // dining
        new("diningTable", "dining", 180, 90, 75, "#c8a67a"),
        new("diningTableRound", "dining", 120, 120, 75, "#e2cfae"),
        new("chair", "dining", 45, 52, 88, "#3a3b3e"),
        new("barStool", "dining", 40, 40, 75, "#3a3b3e"),
        new("bench", "dining", 160, 38, 46, "#c8a67a"),
        new("diningTableSquare", "dining", 90, 90, 75, "#c8a67a"),
        new("chairArm", "dining", 58, 56, 80, "#6b5442"),
        // bedroom
        new("bedDouble", "bedroom", 180, 210, 50, "#e9e6e1"),
        new("bedSingle", "bedroom", 100, 210, 50, "#e9e6e1"),
        new("bunkBed", "bedroom", 100, 210, 165, "#e2cfae"),
        new("crib", "bedroom", 70, 130, 90, "#f2efe9"),
        new("nightstand", "bedroom", 50, 40, 50, "#e8e4dc"),
        new("wardrobe", "bedroom", 200, 60, 220, "#f2efe9"),
        new("dresser", "bedroom", 120, 50, 85, "#e8e4dc"),
        new("bedBoxspring", "bedroom", 180, 210, 65, "#8b8f97"),
        new("vanity", "bedroom", 110, 45, 76, "#f2efe9"),
        new("changingTable", "bedroom", 90, 55, 95, "#f2efe9"),
        new("toyBox", "bedroom", 80, 40, 45, "#e8b04f"),
        new("clothesRail", "bedroom", 120, 45, 160, "#2f3033"),
        // kitchen
        new("kitchenCounter", "kitchen", 240, 62, 90, "#f2efe9"),
        new("kitchenIsland", "kitchen", 200, 100, 90, "#f2efe9"),
        new("wallCabinet", "kitchen", 240, 35, 70, "#f2efe9", 145),
        new("fridge", "kitchen", 60, 65, 185, "#d9dadc"),
        new("stove", "kitchen", 60, 60, 90, "#2f3033"),
        new("sinkKitchen", "kitchen", 80, 60, 90, "#f2efe9"),
        new("dishwasher", "kitchen", 60, 60, 85, "#d9dadc"),
        new("tallCabinet", "kitchen", 60, 60, 215, "#f2efe9"),
        new("ovenTower", "kitchen", 60, 60, 215, "#f2efe9"),
        new("rangeHood", "kitchen", 90, 50, 60, "#c9cbcf", 150),
        // bathroom
        new("toilet", "bathroom", 38, 62, 80, "#ffffff"),
        new("washbasin", "bathroom", 60, 46, 85, "#ffffff"),
        new("bathtub", "bathroom", 170, 75, 58, "#ffffff"),
        new("shower", "bathroom", 90, 90, 200, "#dfe7ea"),
        new("washingMachine", "bathroom", 60, 60, 85, "#f2f2f2"),
        new("walkInShower", "bathroom", 140, 90, 200, "#dfe7ea"),
        new("doubleWashbasin", "bathroom", 140, 50, 85, "#ffffff"),
        new("mirrorCabinet", "bathroom", 80, 15, 70, "#e8e4dc", 120),
        new("towelRadiator", "bathroom", 50, 8, 120, "#f2f2f2", 20),
        new("bidet", "bathroom", 38, 56, 40, "#ffffff"),
        new("dryer", "bathroom", 60, 60, 85, "#f2f2f2"),
        // office
        new("desk", "office", 140, 70, 75, "#e2cfae"),
        new("officeChair", "office", 62, 62, 110, "#2f3033"),
        new("shelf", "office", 80, 35, 180, "#e8e4dc"),
        new("deskCorner", "office", 160, 140, 75, "#e2cfae"),
        new("drawerUnit", "office", 42, 55, 60, "#e8e4dc"),
        new("monitor", "office", 60, 20, 45, "#1d1d1f", 75),
        // hallway
        new("coatRack", "hallway", 45, 45, 180, "#3a3b3e"),
        new("shoeCabinet", "hallway", 100, 30, 100, "#e8e4dc"),
        new("umbrellaStand", "hallway", 25, 25, 55, "#2f3033"),
        new("hallBench", "hallway", 100, 35, 48, "#c8a67a"),
        // outdoor
        new("gardenTable", "outdoor", 140, 80, 74, "#3a3b3e"),
        new("gardenChair", "outdoor", 56, 58, 85, "#3a3b3e"),
        new("sunLounger", "outdoor", 70, 195, 35, "#b08a5f"),
        new("parasol", "outdoor", 250, 250, 240, "#e9e2d6"),
        new("grill", "outdoor", 120, 55, 110, "#2f3033"),
        new("planter", "outdoor", 100, 40, 45, "#6b6f74"),
        // decor
        new("rug", "decor", 200, 140, 1, "#c9c2b8"),
        new("rugRound", "decor", 160, 160, 1, "#c9c2b8"),
        new("plant", "decor", 50, 50, 120, "#5f8a4f"),
        new("floorLamp", "decor", 40, 40, 165, "#2f3033"),
        new("pendantLamp", "decor", 50, 50, 30, "#1d1d1f", 200),
        new("mirror", "decor", 60, 4, 160, "#d6dde0", 20),
        new("artwork", "decor", 90, 4, 60, "#c2a27e", 140),
        new("curtain", "decor", 200, 12, 250, "#d9d2c5"),
        new("wallShelf", "decor", 100, 22, 4, "#c8a67a", 150),
        new("ceilingLamp", "decor", 50, 50, 12, "#f2efe9", 238),
        new("floorVase", "decor", 40, 40, 110, "#d8cbb8"),
        // structure
        new("stairs", "structure", 100, 300, 280, "#c8a67a"),
        new("column", "structure", 30, 30, 260, "#e9e6e1"),
        new("radiator", "structure", 100, 10, 60, "#f2f2f2", 15),
        new("spiralStairs", "structure", 160, 160, 280, "#c8a67a"),
        new("woodStove", "structure", 50, 45, 110, "#2f3033"),
    ];

    private static readonly Dictionary<string, ItemKind> ByKind = Items.ToDictionary(i => i.Kind, StringComparer.Ordinal);

    public static ItemKind? Find(string? kind) => kind is not null && ByKind.TryGetValue(kind, out var item) ? item : null;

    public static bool IsFlooring(string? id) => Floorings.Any(f => f.Id == id);

    /// <summary>The flooring a room of this type gets when nobody chose one.</summary>
    public static string DefaultFlooring(string type) => type switch
    {
        "kitchen" or "bathroom" or "wc" or "utility" => "tilesLight",
        "hallway" => "stone",
        "balcony" => "concrete",
        "garage" or "storage" => "concrete",
        "bedroom" or "kids" => "ash",
        _ => "oak",
    };

    /// <summary>The colour of a room on the plan (a soft tint per type, the walls in 3D take <c>rooms[].wall</c>).</summary>
    public static string RoomTint(string type) => type switch
    {
        "living" => "#f3ebdd",
        "kitchen" => "#eef0e6",
        "dining" => "#f4ece2",
        "bedroom" => "#ece9f3",
        "kids" => "#f6ece6",
        "bathroom" or "wc" => "#e5eff3",
        "hallway" => "#efeeec",
        "office" => "#e9eef3",
        "balcony" => "#ebf1e7",
        _ => "#f0eeeb",
    };

    public static string RoomName(string type) => Text.T("Catalog.Room." + type);

    /// <summary>
    /// The catalog as the editor takes it (a JSON block in the page): the groups, the furniture with labels and sizes, the room types with tints and names,
    /// the floorings and the openings, all labelled in the language of the request.
    /// </summary>
    public static string ClientJson()
    {
        var data = new
        {
            groups = Groups.Select(g => new { id = g, label = Text.T("Catalog.Group." + g) }),
            items = Items.Select(i => new { kind = i.Kind, group = i.Group, label = Text.T("Catalog.Item." + i.Kind), w = i.Width, d = i.Depth, h = i.Height, color = i.Color, elev = i.Elevation }),
            rooms = RoomTypes.Select(t => new { type = t, label = RoomName(t), tint = RoomTint(t), floor = DefaultFlooring(t) }),
            floorings = Floorings.Select(f => new { id = f.Id, label = Text.T("Catalog.Floor." + f.Id), color = f.Color }),
            finishGroups = FinishGroups.Select(g => new { id = g, label = Text.T("Catalog.FinishGroup." + g) }),
            finishes = WallFinishes.Select(f => new { id = f.Id, label = Text.T("Catalog.Finish." + f.Id), color = f.Color, group = f.Group, ownColor = f.OwnColor }),
            openings = OpeningTypes.Select(o => new { type = o, label = Text.T("Catalog.Opening." + o), door = IsDoor(o) }),
        };
        return JsonSerializer.Serialize(data);
    }

    /// <summary>The wall finishes for the instruction of the AI: id and usual colour.</summary>
    public static string FinishesForInstruction() => string.Join(", ", WallFinishes.Select(f => $"{f.Id} ({f.Color})"));

    /// <summary>The catalog for the instruction of the AI: one line per kind with its usual size.</summary>
    public static string ForInstruction()
    {
        var lines = Items.Select(i => $"- {i.Kind} ({i.Group}): {i.Width} x {i.Depth} x {i.Height} cm" + (i.Elevation > 0 ? $", {i.Elevation} cm above the floor" : string.Empty));
        return string.Join('\n', lines);
    }
}
