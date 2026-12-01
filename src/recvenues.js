import { TotemPark } from './totempark.js';
import { StormWall } from './stormwall.js';
import { WreckBeach } from './wreckbeach.js';

export const recVenues = (ctx, ui) => [new TotemPark(ctx, ui), new StormWall(ctx, ui), new WreckBeach(ctx, ui)];
