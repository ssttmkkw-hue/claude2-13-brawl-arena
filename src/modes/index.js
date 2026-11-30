import gemGrab from './gem-grab.js';
import showdown from './showdown.js';
import knockout from './knockout.js';
import hotZone from './hot-zone.js';
import bounty from './bounty.js';
import crystalBall from './crystal-ball.js';
export const MODES = { gemgrab: gemGrab, showdown, knockout, hotzone: hotZone, bounty, ball: crystalBall };
export const MODE_IDS = Object.keys(MODES);
