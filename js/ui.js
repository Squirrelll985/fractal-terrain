// 控制台交互层：读取表单状态并同步按钮、滑块与数值显示。

const RANGE_KEYS = ['octaves', 'persistence', 'lacunarity', 'roughness', 'heightScale', 'waterLevel'];

function clampText(value, digits = 2) {
  return Number(value).toFixed(digits);
}

export class TerrainUI {
  constructor(state, handlers) {
    this.state = state;
    this.handlers = handlers;
    this.el = {
      seed: document.getElementById('seed'),
      randomSeed: document.getElementById('randomSeed'),
      algorithm: document.getElementById('algorithm'),
      resolution: document.getElementById('resolution'),
      octaves: document.getElementById('octaves'),
      octavesValue: document.getElementById('octavesValue'),
      persistence: document.getElementById('persistence'),
      persistenceValue: document.getElementById('persistenceValue'),
      lacunarity: document.getElementById('lacunarity'),
      lacunarityValue: document.getElementById('lacunarityValue'),
      roughness: document.getElementById('roughness'),
      roughnessValue: document.getElementById('roughnessValue'),
      heightScale: document.getElementById('heightScale'),
      heightScaleValue: document.getElementById('heightScaleValue'),
      waterLevel: document.getElementById('waterLevel'),
      waterLevelValue: document.getElementById('waterLevelValue'),
      wireframe: document.getElementById('wireframe'),
      contour: document.getElementById('contour'),
      autoRotate: document.getElementById('autoRotate'),
      lightRow: document.getElementById('lightRow'),
      viewPresets: document.getElementById('viewPresets'),
      regenerate: document.getElementById('regenerate'),
      download: document.getElementById('download'),
      fps: document.getElementById('fps'),
      triangles: document.getElementById('triangles'),
      generateTime: document.getElementById('generateTime'),
      vertices: document.getElementById('vertices'),
      waterCoverage: document.getElementById('waterCoverage'),
      loadingDetail: document.getElementById('loadingDetail'),
      error: document.getElementById('error'),
      errorText: document.getElementById('errorText'),
    };
    this.bind();
    this.sync(state);
  }

  bind() {
    const { el, handlers } = this;
    for (const key of RANGE_KEYS) {
      const input = el[key];
      if (!input) continue;
      input.addEventListener('input', () => {
        const value = Number(input.value);
        this.state[key] = value;
        this.updateRange(key);
        handlers.onChange(key, value);
      });
    }

    el.seed.addEventListener('change', () => {
      this.state.seed = el.seed.value.trim() || '20261102';
      handlers.onGenerate();
    });
    el.seed.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        el.seed.blur();
        this.state.seed = el.seed.value.trim() || '20261102';
        handlers.onGenerate();
      }
    });

    el.randomSeed.addEventListener('click', () => {
      const seed = String(Math.floor(10000000 + Math.random() * 89999999));
      el.seed.value = seed;
      this.state.seed = seed;
      handlers.onGenerate();
    });

    el.algorithm.addEventListener('change', () => {
      this.state.algorithm = el.algorithm.value;
      handlers.onGenerate();
    });

    el.resolution.addEventListener('change', () => {
      this.state.resolution = Number(el.resolution.value);
      handlers.onGenerate();
    });

    el.wireframe.addEventListener('change', () => {
      this.state.wireframe = el.wireframe.checked;
      handlers.onDisplay();
    });
    el.contour.addEventListener('change', () => {
      this.state.contour = el.contour.checked;
      handlers.onDisplay();
    });
    el.autoRotate.addEventListener('change', () => {
      this.state.autoRotate = el.autoRotate.checked;
    });

    el.lightRow.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-light]');
      if (!button) return;
      this.state.light = button.dataset.light;
      for (const item of el.lightRow.querySelectorAll('button')) {
        item.classList.toggle('active', item === button);
      }
    });

    el.viewPresets.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-view]');
      if (!button) return;
      this.state.view = button.dataset.view;
      for (const item of el.viewPresets.querySelectorAll('button')) {
        item.classList.toggle('active', item === button);
      }
      handlers.onView(button.dataset.view);
    });

    el.regenerate.addEventListener('click', () => handlers.onGenerate());
    el.download.addEventListener('click', () => handlers.onDownload());
  }

  updateRange(key) {
    const input = this.el[key];
    const output = this.el[`${key}Value`];
    if (!input) return;
    const min = Number(input.min);
    const max = Number(input.max);
    const value = Number(input.value);
    const ratio = ((value - min) / (max - min)) * 100;
    input.style.setProperty('--p', `${ratio}%`);
    if (output) {
      if (key === 'octaves' || key === 'heightScale') output.textContent = String(value);
      else output.textContent = value.toFixed(2);
    }
  }

  sync(state) {
    const { el } = this;
    el.seed.value = String(state.seed);
    el.algorithm.value = state.algorithm;
    el.resolution.value = String(state.resolution);
    for (const key of RANGE_KEYS) {
      el[key].value = String(state[key]);
      this.updateRange(key);
    }
    el.wireframe.checked = state.wireframe;
    el.contour.checked = state.contour;
    el.autoRotate.checked = state.autoRotate;
    for (const button of el.lightRow.querySelectorAll('button')) {
      button.classList.toggle('active', button.dataset.light === state.light);
    }
    for (const button of el.viewPresets.querySelectorAll('button')) {
      button.classList.toggle('active', button.dataset.view === state.view);
    }
    el.loadingDetail.textContent = `${state.resolution - 1} × ${state.resolution - 1} GRID`;
  }

  updateStats(stats) {
    const { el } = this;
    el.triangles.textContent = stats.triangles.toLocaleString('en-US');
    el.vertices.textContent = stats.vertices.toLocaleString('en-US');
    el.generateTime.textContent = stats.generateMs.toFixed(1);
    el.waterCoverage.textContent = `水域 ${(stats.waterCoverage * 100).toFixed(1).padStart(4, '0')}%`;
  }

  updateFps(fps) {
    this.el.fps.textContent = fps > 0 ? fps.toFixed(0) : '--';
  }

  showError(message) {
    this.el.error.hidden = false;
    this.el.errorText.textContent = message;
    document.body.classList.add('ready');
  }
}
