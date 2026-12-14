import {Element, type Point, type Rect} from 'sn-plugin-lib';

const CELL = 4; // Pixels.
const ELLIPSE_POINTS = 64;

/** Remembers which parts of a page are in use. */
export class PageMap {
  private readonly columns: number;
  private readonly rows: number;
  private readonly used: Uint8Array;
  /** Number of used cells above and to the left of each cell. */
  private sums: Uint32Array | null = null;

  constructor(private readonly size: {width: number; height: number}) {
    this.columns = Math.ceil(size.width / CELL);
    this.rows = Math.ceil(size.height / CELL);
    this.used = new Uint8Array(this.columns * this.rows);
  }

  addLine(points: Point[]) {
    points.forEach((point, i) => {
      const from = points[Math.max(0, i - 1)];
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(point.x - from.x, point.y - from.y) / CELL),
      );
      for (let step = 1; step <= steps; step++) {
        const x = from.x + ((point.x - from.x) * step) / steps;
        const y = from.y + ((point.y - from.y) * step) / steps;
        this.addRect({left: x, top: y, right: x, bottom: y});
      }
    });
  }

  addRect(rect: Rect) {
    const {left, top, right, bottom} = this.cells(rect);
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        this.used[row * this.columns + column] = 1;
      }
    }
    this.sums = null;
  }

  /** True if the rectangle is on the page and nothing is within `clearance` of it. */
  isFree(rect: Rect, clearance: number): boolean {
    if (
      rect.left < 0 ||
      rect.top < 0 ||
      rect.right > this.size.width ||
      rect.bottom > this.size.height
    ) {
      return false;
    }
    const {left, top, right, bottom} = this.cells({
      left: rect.left - clearance,
      top: rect.top - clearance,
      right: rect.right + clearance,
      bottom: rect.bottom + clearance,
    });
    this.sums ??= this.sum();
    const sum = (row: number, column: number) =>
      this.sums![row * (this.columns + 1) + column];
    return (
      sum(bottom + 1, right + 1) -
        sum(top, right + 1) -
        sum(bottom + 1, left) +
        sum(top, left) ===
      0
    );
  }

  private sum(): Uint32Array {
    const stride = this.columns + 1;
    const sums = new Uint32Array(stride * (this.rows + 1));
    for (let row = 0; row < this.rows; row++) {
      let line = 0;
      for (let column = 0; column < this.columns; column++) {
        line += this.used[row * this.columns + column];
        sums[(row + 1) * stride + column + 1] =
          sums[row * stride + column + 1] + line;
      }
    }
    return sums;
  }

  /** The cells of a rectangle. It is empty (right < left) if it is off the page. */
  private cells({left, top, right, bottom}: Rect): Rect {
    return {
      left: Math.max(0, Math.floor(left / CELL)),
      top: Math.max(0, Math.floor(top / CELL)),
      right: Math.min(this.columns - 1, Math.floor(right / CELL)),
      bottom: Math.min(this.rows - 1, Math.floor(bottom / CELL)),
    };
  }
}

/** Maps everything on the page. `selection` is where the selected handwriting is. */
export async function mapPage(
  elements: Element[],
  size: {width: number; height: number},
  selection: Rect,
): Promise<PageMap> {
  const map = new PageMap(size);
  await Promise.all(
    elements.map(async element => {
      if (element.stroke) {
        const {points} = element.stroke;
        const count = await points.size();
        if (count > 0) {
          map.addLine(await points.getRange(0, count));
        }
      }
      const {geometry, fiveStar, picture, textBox} = element;
      if (fiveStar?.points) {
        map.addLine(fiveStar.points);
      }
      if (geometry) {
        map.addLine(outline(geometry));
      }
      const area = element.link ?? element.title;
      const rect =
        picture?.rect ??
        textBox?.textRect ??
        (area && {
          left: area.X,
          top: area.Y,
          right: area.X + area.width,
          bottom: area.Y + area.height,
        });
      // Someone who writes on top of a picture wants the diagrams there, too.
      if (rect && !contains(rect, selection)) {
        map.addRect(rect);
      }
    }),
  );
  return map;
}

function outline(geometry: NonNullable<Element['geometry']>): Point[] {
  const {points, ellipseCenterPoint: center} = geometry;
  if (!center) {
    // Polygons are closed.
    return points?.length ? [...points, points[0]] : [];
  }
  const [cos, sin] = [
    Math.cos(geometry.ellipseAngle),
    Math.sin(geometry.ellipseAngle),
  ];
  return Array.from({length: ELLIPSE_POINTS + 1}, (_, i) => {
    const angle = (2 * Math.PI * i) / ELLIPSE_POINTS;
    const x = geometry.ellipseMajorAxisRadius * Math.cos(angle);
    const y = geometry.ellipseMinorAxisRadius * Math.sin(angle);
    return {x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos};
  });
}

function contains(outer: Rect, inner: Rect): boolean {
  const x = (inner.left + inner.right) / 2;
  const y = (inner.top + inner.bottom) / 2;
  return (
    x >= outer.left && x <= outer.right && y >= outer.top && y <= outer.bottom
  );
}
