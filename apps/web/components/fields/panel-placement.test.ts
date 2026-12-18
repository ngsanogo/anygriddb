import { describe, expect, it } from "vitest";
import { notePlacement, panelPlacement, viewportBox } from "./panel-placement";

const SCREEN = { top: 0, left: 0, right: 1440, bottom: 900 };
const PANEL = { width: 288, height: 320 };

describe("panelPlacement", () => {
  it("opens from the cell's top left corner when there is room", () => {
    const cell = { top: 112, left: 600, right: 780, bottom: 144 };
    expect(panelPlacement(cell, PANEL, SCREEN)).toEqual({
      x: "start",
      y: "below",
    });
  });

  it("aligns on the cell's right edge in the last column", () => {
    const cell = { top: 112, left: 1206, right: 1386, bottom: 144 };
    expect(panelPlacement(cell, PANEL, SCREEN).x).toBe("end");
  });

  it("opens upward near the bottom of what can be seen", () => {
    const cell = { top: 800, left: 600, right: 780, bottom: 832 };
    expect(panelPlacement(cell, PANEL, SCREEN).y).toBe("above");
  });

  it("stays put when the other side has no more room", () => {
    // A narrow, short window: neither side fits, the panel keeps its place.
    const small = { top: 0, left: 0, right: 300, bottom: 200 };
    const cell = { top: 100, left: 100, right: 200, bottom: 132 };
    expect(panelPlacement(cell, PANEL, small)).toEqual({
      x: "start",
      y: "below",
    });
  });

  it("reads the box that clips the grid, not only the window", () => {
    const grid = { top: 80, left: 240, right: 1024, bottom: 900 };
    const cell = { top: 112, left: 776, right: 906, bottom: 144 };
    expect(panelPlacement(cell, PANEL, grid).x).toBe("end");
  });
});

describe("notePlacement", () => {
  const NOTE = { width: 240, height: 40 };

  it("goes under the field when there is room", () => {
    const field = { top: 112, left: 600, right: 780, bottom: 144 };
    expect(notePlacement(field, NOTE, SCREEN)).toEqual({
      x: "start",
      y: "below",
    });
  });

  it("goes over a field near the bottom of what can be seen", () => {
    // 4 pixels apart and 40 high: from 864 it would end at 904, past 900.
    const field = { top: 828, left: 600, right: 780, bottom: 860 };
    expect(notePlacement(field, NOTE, SCREEN).y).toBe("above");
  });

  it("stays under a field when exactly enough room is left", () => {
    const field = { top: 824, left: 600, right: 780, bottom: 856 };
    expect(notePlacement(field, NOTE, SCREEN).y).toBe("below");
  });

  it("stays under when neither side has the room", () => {
    const short = { top: 0, left: 0, right: 400, bottom: 70 };
    const field = { top: 10, left: 0, right: 200, bottom: 42 };
    expect(notePlacement(field, NOTE, short).y).toBe("below");
  });

  it("ends on the field's right edge at the right of the screen", () => {
    const field = { top: 112, left: 1300, right: 1430, bottom: 144 };
    expect(notePlacement(field, NOTE, SCREEN).x).toBe("end");
  });
});

describe("viewportBox", () => {
  it("is the window where nothing hides part of it", () => {
    expect(viewportBox({ innerWidth: 1440, innerHeight: 900 })).toEqual(SCREEN);
  });

  it("leaves out what a phone's keyboard covers", () => {
    // 390 by 844, the keyboard over the bottom 336 pixels.
    const view = {
      innerWidth: 390,
      innerHeight: 844,
      visualViewport: { offsetTop: 0, offsetLeft: 0, width: 390, height: 508 },
    };
    expect(viewportBox(view)).toEqual({
      top: 0,
      left: 0,
      right: 390,
      bottom: 508,
    });
  });

  it("follows a page zoomed in and moved", () => {
    const view = {
      innerWidth: 1440,
      innerHeight: 900,
      visualViewport: {
        offsetTop: 300,
        offsetLeft: 200,
        width: 720,
        height: 450,
      },
    };
    expect(viewportBox(view)).toEqual({
      top: 300,
      left: 200,
      right: 920,
      bottom: 750,
    });
  });
});
