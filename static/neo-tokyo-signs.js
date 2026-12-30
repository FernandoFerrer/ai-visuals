// Each fixture has a physical size, a mounting style, and its own phosphor tint.
export const SIGNS = {
  ramen: {
    cell: 0,
    width: 0.49,
    height: 1.31,
    mount: "blade",
    tint: [0.13, 0.88, 1],
    color: 0.16,
  },
  izakaya: {
    cell: 1,
    width: 0.75,
    height: 0.75,
    mount: "blade",
    tint: [1, 0.37, 0.31],
    color: 0.55,
  },
  drinks: {
    cell: 2,
    width: 1.19,
    height: 0.47,
    mount: "wall",
    tint: [0.26, 0.94, 0.64],
    color: 0.91,
  },
  yakitori: {
    cell: 3,
    width: 1.46,
    height: 0.46,
    mount: "wall",
    tint: [1, 0.49, 0.28],
    color: 0.56,
  },
  bowl: {
    cell: 4,
    width: 0.68,
    height: 0.62,
    mount: "blade",
    tint: [0.22, 0.79, 1],
    color: 0.18,
  },
  coffee: {
    cell: 5,
    width: 0.73,
    height: 0.82,
    mount: "blade",
    tint: [0.61, 0.49, 1],
    color: 0.86,
  },
  alley: {
    cell: 6,
    width: 1.53,
    height: 0.47,
    mount: "hanging",
    tint: [0.53, 0.72, 1],
    color: 0.5,
  },
  transit: {
    cell: 7,
    width: 0.96,
    height: 1.21,
    mount: "display",
    tint: [0.31, 0.75, 1],
    color: 0.12,
  },
  tower: {
    cell: 8,
    width: 1.14,
    height: 6.05,
    mount: "blade",
    tint: [1, 0.27, 0.68],
    color: 0.55,
  },
  inn: {
    cell: 9,
    width: 0.79,
    height: 2.46,
    mount: "blade",
    tint: [0.74, 1, 0.41],
    color: 0.17,
  },
  arcade: {
    cell: 10,
    width: 2.48,
    height: 0.71,
    mount: "hanging",
    tint: [0.38, 0.62, 1],
    color: 0.82,
  },
  oden: {
    cell: 11,
    width: 0.53,
    height: 0.93,
    mount: "blade",
    tint: [1, 0.77, 0.39],
    color: 0.52,
  },
  rooftop: {
    cell: 12,
    width: 2.32,
    height: 1.41,
    mount: "roof",
    tint: [0.38, 0.92, 1],
    color: 0.11,
  },
};

export const HOLOGRAM_LABELS = {
  citrus: { cell: 13, title: "レモン", subtitle: "CITRUS SODA" },
  koi: { cell: 14, title: "錦鯉", subtitle: "KOI GARDEN" },
  sakura: { cell: 15, title: "夜桜", subtitle: "NIGHT BLOOM" },
  crane: { cell: 16, title: "折鶴", subtitle: "PAPER CRANE" },
  jellyfish: { cell: 17, title: "海月", subtitle: "MOON JELLY" },
};
export const PORTRAIT_CELL = 18;

const SIZE = 256;
const COLUMNS = 4;
const ROWS = 8; // Power of two for mipmapped WebGL 1 uploads.
const FONT = '"Yu Gothic", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif';

export function signUV(cell) {
  const x = (cell % COLUMNS) / COLUMNS;
  const y = 1 - (Math.floor(cell / COLUMNS) + 1) / ROWS;
  // The gutter leaves room for the display shader's horizontal shift.
  return [x + 0.004, y + 0.004, x + 1 / COLUMNS - 0.004, y + 1 / ROWS - 0.004];
}

export function makeSignAtlas(portrait) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE * COLUMNS;
  canvas.height = SIZE * ROWS;
  const draw = canvas.getContext("2d");
  const circle = (x, y, radius) => {
    draw.beginPath();
    draw.arc(x, y, radius, 0, Math.PI * 2);
  };
  const label = (text, x, y, size, ink = "#fff", family = FONT) => {
    draw.font = `600 ${size}px ${family}`;
    draw.fillStyle = ink;
    draw.fillText(text, x, y, 208);
  };
  const upright = (text, x, y, size, sign, ink) => {
    // Keep glyphs proportional after the square atlas cell is stretched onto a blade.
    draw.save();
    draw.translate(x, y);
    draw.scale(1, sign.width / sign.height);
    label(text, 0, 0, size, ink);
    draw.restore();
  };
  const frame = (radius, fill, border) => {
    draw.beginPath();
    draw.roundRect(11, 11, 234, 234, radius);
    draw.fillStyle = fill;
    draw.fill();
    if (border) {
      draw.strokeStyle = border;
      draw.stroke();
    }
  };
  const line = (points) => {
    draw.beginPath();
    points.forEach(([x, y], i) => (i ? draw.lineTo(x, y) : draw.moveTo(x, y)));
    draw.stroke();
  };
  const bowl = () => {
    line([
      [51, 132],
      [205, 132],
    ]);
    draw.beginPath();
    draw.moveTo(59, 132);
    draw.bezierCurveTo(68, 199, 186, 199, 197, 132);
    draw.stroke();
    line([
      [106, 192],
      [150, 192],
    ]);
    for (const x of [100, 128, 156]) {
      draw.beginPath();
      draw.moveTo(x, 109);
      draw.bezierCurveTo(x + 24, 91, x - 15, 73, x + 5, 56);
      draw.stroke();
    }
  };

  for (const [name, sign] of Object.entries({ ...SIGNS, ...HOLOGRAM_LABELS })) {
    draw.save();
    draw.translate(
      (sign.cell % COLUMNS) * SIZE,
      Math.floor(sign.cell / COLUMNS) * SIZE,
    );
    draw.lineWidth = 5;
    draw.lineCap = "round";
    draw.lineJoin = "round";
    draw.textAlign = "center";
    draw.textBaseline = "middle";
    draw.strokeStyle = "#fff";
    switch (name) {
      case "ramen":
        frame(7, "#080808", "#a9a9a9");
        line([
          [35, 29],
          [35, 227],
        ]);
        upright("ラ", 140, 50, 123, sign);
        line([
          [140, 81],
          [140, 119],
        ]);
        upright("メ", 140, 152, 123, sign);
        upright("ン", 140, 203, 123, sign);
        break;
      case "izakaya":
        circle(128, 128, 114);
        draw.fillStyle = "#191919";
        draw.fill();
        draw.stroke();
        circle(128, 128, 99);
        draw.strokeStyle = "#777";
        draw.stroke();
        label("酒", 128, 120, 132);
        label("居酒屋", 128, 198, 29, "#d2d2d2");
        break;
      case "drinks":
        frame(9, "#181818", "#535353");
        label("自動販売", 128, 106, 51);
        label("COLD DRINKS", 128, 177, 24, "#a9a9a9", "sans-serif");
        line([
          [34, 207],
          [222, 207],
        ]);
        break;
      case "yakitori":
        frame(4, "#171717");
        line([
          [28, 36],
          [228, 36],
        ]);
        label("焼き鳥", 128, 111, 72);
        label("炭火", 128, 191, 37, "#b0b0b0");
        break;
      case "bowl":
        circle(128, 128, 114);
        draw.fillStyle = "#101010";
        draw.fill();
        draw.strokeStyle = "#929292";
        draw.stroke();
        draw.strokeStyle = "#fff";
        draw.lineWidth = 7;
        bowl();
        break;
      case "coffee":
        frame(58, "#111", "#777");
        draw.beginPath();
        draw.moveTo(64, 59);
        draw.lineTo(156, 59);
        draw.quadraticCurveTo(152, 123, 108, 123);
        draw.quadraticCurveTo(71, 123, 64, 59);
        draw.moveTo(155, 67);
        draw.bezierCurveTo(196, 60, 197, 105, 148, 105);
        draw.stroke();
        line([
          [58, 135],
          [175, 135],
        ]);
        label("喫茶", 128, 182, 63);
        break;
      case "alley":
        frame(13, "#121212", "#d0d0d0");
        label("夜の路地", 127, 100, 60);
        label("NIGHT ALLEY", 128, 176, 26, "#a9a9a9", "sans-serif");
        break;
      case "transit":
        frame(10, "#0b0b0b", "#6f6f6f");
        draw.strokeStyle = "#a0a0a0";
        line([
          [44, 153],
          [90, 110],
          [150, 110],
          [203, 61],
        ]);
        line([
          [90, 110],
          [90, 59],
          [143, 59],
        ]);
        line([
          [150, 110],
          [150, 154],
          [210, 154],
        ]);
        for (const [x, y] of [
          [44, 153],
          [90, 110],
          [150, 110],
          [203, 61],
          [143, 59],
          [210, 154],
        ]) {
          circle(x, y, 7);
          draw.fillStyle = "#fff";
          draw.fill();
        }
        label("駅 ↗", 128, 206, 47);
        break;
      case "tower":
        frame(8, "#181818", "#8c8c8c");
        draw.strokeStyle = "#d9d9d9";
        line([
          [35, 18],
          [35, 238],
        ]);
        line([
          [221, 18],
          [221, 238],
        ]);
        ["電", "気", "街"].forEach((letter, i) =>
          upright(letter, 128, 46 + i * 77, 146, sign),
        );
        break;
      case "inn":
        frame(23, "#141414", "#e7e7e7");
        circle(128, 46, 13);
        draw.stroke();
        upright("旅", 128, 105, 137, sign);
        upright("館", 128, 191, 137, sign);
        break;
      case "arcade":
        draw.beginPath();
        draw.moveTo(12, 72);
        for (const [x, y] of [
          [37, 22],
          [219, 22],
          [244, 72],
          [244, 184],
          [219, 234],
          [37, 234],
          [12, 184],
        ])
          draw.lineTo(x, y);
        draw.closePath();
        draw.fillStyle = "#151515";
        draw.fill();
        draw.stroke();
        label("ゲーム", 128, 102, 59);
        label("ARCADE", 128, 177, 42, "#c8c8c8", "sans-serif");
        break;
      case "oden":
        frame(17, "#a9a9a9", "#fafafa");
        ["お", "で", "ん"].forEach((letter, i) =>
          upright(letter, 128, 55 + i * 69, 99, sign, "#0b0b0b"),
        );
        break;
      case "rooftop":
        label("東京", 128, 83, 106);
        draw.strokeStyle = "#9a9a9a";
        line([
          [24, 152],
          [231, 152],
        ]);
        label("24 H", 128, 193, 53, "#efefef", "sans-serif");
        break;
      default:
        label(sign.title, 128, 89, 99);
        label(sign.subtitle, 128, 190, 36, "#dedede", "sans-serif");
        break;
    }
    draw.restore();
  }
  draw.drawImage(portrait, (PORTRAIT_CELL % COLUMNS) * SIZE + 5,
    Math.floor(PORTRAIT_CELL / COLUMNS) * SIZE + 8, SIZE - 10, SIZE - 16);
  return canvas;
}
