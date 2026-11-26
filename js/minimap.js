// 右上角高度图缩略图：显示水域、地形色带与相机注视点。

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function terrainColor(h, waterLevel, slope) {
  const deep = [22, 60, 72];
  const shallow = [50, 106, 110];
  const sand = [190, 172, 118];
  const grass = [99, 132, 74];
  const forest = [55, 84, 47];
  const rock = [112, 108, 99];
  const snow = [228, 228, 220];

  if (h < waterLevel) {
    const t = Math.max(0, h / Math.max(waterLevel, 0.001));
    return mix(deep, shallow, t * 0.85);
  }
  const t = (h - waterLevel) / Math.max(1 - waterLevel, 0.001);
  let color = mix(sand, grass, Math.min(1, t / 0.16));
  color = mix(color, forest, Math.max(0, Math.min(1, (t - 0.12) / 0.3)));
  color = mix(color, rock, Math.max(0, Math.min(1, (t - 0.45) / 0.22)));
  color = mix(color, snow, Math.max(0, Math.min(1, (t - 0.72) / 0.18)));
  if (slope > 0.45) color = mix(color, rock, (slope - 0.45) * 0.6);
  return color;
}

export function drawMinimap(canvas, field, size, waterLevel, target) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const image = ctx.createImageData(width, height);
  const data = image.data;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(size - 1, Math.floor((x / width) * size));
      const sy = Math.min(size - 1, Math.floor((y / height) * size));
      const h = field[sy * size + sx];
      const hx = Math.min(size - 1, Math.max(0, sx + 1));
      const hz = Math.min(size - 1, Math.max(0, sy + 1));
      const slope = Math.abs(field[sy * size + hx] - h) * 3.2 +
        Math.abs(field[hz * size + sx] - h) * 3.2;
      const color = terrainColor(h, waterLevel, slope);
      const idx = (y * width + x) * 4;
      data[idx] = color[0];
      data[idx + 1] = color[1];
      data[idx + 2] = color[2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 网格与注视点。
  ctx.save();
  ctx.strokeStyle = 'rgba(238, 230, 210, 0.18)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const px = (width / 4) * i;
    const py = (height / 4) * i;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(width, py); ctx.stroke();
  }
  if (target) {
    const tx = ((target[0] / 100) + 0.5) * width;
    const tz = ((target[2] / 100) + 0.5) * height;
    ctx.strokeStyle = 'rgba(246, 236, 208, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(tx, tz, 4.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(tx, tz, 8.5, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
