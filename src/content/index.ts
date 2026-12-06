// The content pack for the mill toy. Content is data. Nothing in here is code.
import core from "./alderreach/core.json";
import world from "./alderreach/world.json";
import story from "./alderreach/story.json";
import strings from "./strings.en.json";

export const BUILD = "0.18.0";

export const rawPack = {
  id: "alderreach.mill_toy",
  start: { zone: "alderreach.mill_road", spawn: "start" },
  ...core,
  ...world,
  ...story,
  strings,
};
