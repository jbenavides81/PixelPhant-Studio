import { windowPlacement } from '../kit/placement';

// Where the window appears: the BC6 app kit's (src/kit/placement.ts). Test runs set
// PIXELPHANT_TEST_WINDOW=left, and PIXELPHANT_TEST_SCREEN=1024x728 for a smaller space.
export const { isTestWindow, placeAndShow } = windowPlacement('PIXELPHANT');
