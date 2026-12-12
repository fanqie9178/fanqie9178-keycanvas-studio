const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const defaultProject = () => ({
  name: "未命名设计",
  layout: "26",
  activePanel: "key",
  backgroundColor: "#f4e3eb",
  backgroundImage: null,
  keyColor: "#383438",
  keyBackground: "#ffffff",
  keyRadius: 11,
  keyOpacity: 100,
  keyHeight: 0,
  keyShadow: "#d7d2d4",
  font: "Noto Sans SC",
  text: "你好 · 创作 · 灵感",
  sound: "soft",
  selectedKey: null,
  keyImages: {},
  stickers: [],
  assets: [],
});

let project = defaultProject();
let activeAsset = null;
let assetFilter = "all";
let replaceAssetRequested = false;
let undoStack = [];
let saveTimer;
let toastTimer;
let audioContext;
let currentAudio;

const keyRows = {
  "26": [
    ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
    ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
    [{ label: "⇧", special: true, wide: true }, "Z", "X", "C", "V", "B", "N", "M", { label: "⌫", special: true, wide: true }],
    [{ label: "符", special: true, wide: true }, { label: "123", special: true }, ",", { label: "空格", special: true, space: true }, ".", { label: "中 / 英", special: true, wide: true }, { label: "发送", special: true, wide: true }],
  ],
  "9": [
    [{ label: "1", sub: ".,?!" }, { label: "2", sub: "ABC" }, { label: "3", sub: "DEF" }],
    [{ label: "4", sub: "GHI" }, { label: "5", sub: "JKL" }, { label: "6", sub: "MNO" }],
    [{ label: "7", sub: "PQRS" }, { label: "8", sub: "TUV" }, { label: "9", sub: "WXYZ" }],
    [{ label: "符", special: true }, { label: "0", sub: "空格" }, { label: "⌫", special: true }],
    [{ label: "123", special: true, wide: true }, { label: "中 / 英", special: true, wide: true }, { label: "发送", special: true, wide: true }],
  ],
};

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function snapshot() {
  undoStack.push(JSON.stringify(project));
  if (undoStack.length > 30) undoStack.shift();
}

function markChanged() {
  $("#save-state").textContent = "未保存的更改";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem("keycanvas-project", JSON.stringify(project));
      $("#save-state").textContent = "已保存到此浏览器";
    } catch {
      $("#save-state").textContent = "自动保存失败";
      showToast("浏览器存储空间不足，请下载工程文件保存");
    }
  }, 900);
}

function getKeyLabel(key) {
  return typeof key === "string" ? key : key.label;
}

function renderKeyboard() {
  const rows = $("#key-rows");
  rows.replaceChildren();
  keyRows[project.layout].forEach((row, rowIndex) => {
    const rowElement = document.createElement("div");
    rowElement.className = "key-row";
    row.forEach((key, keyIndex) => {
      const label = getKeyLabel(key);
      const keyId = `${rowIndex}-${keyIndex}-${label}`;
      const button = document.createElement("button");
      button.className = `key${typeof key === "object" && key.special ? " special" : ""}${typeof key === "object" && key.wide ? " wide" : ""}${typeof key === "object" && key.space ? " space" : ""}`;
      button.dataset.key = keyId;
      button.setAttribute("aria-label", `按键 ${label}`);
      button.style.setProperty("--key-radius", `${project.keyRadius}px`);
      button.style.setProperty("--key-opacity", project.keyOpacity / 100);
      button.style.setProperty("--key-bg", project.keyBackground);
      button.style.setProperty("--key-shadow", project.keyShadow);
      button.style.color = project.keyColor;
      button.style.fontFamily = `"${project.font}", "Noto Sans SC", sans-serif`;
      if (project.selectedKey === "all" || project.selectedKey === keyId) button.classList.add("selected");
      const image = project.keyImages[keyId];
      if (image) {
        const img = document.createElement("img");
        img.className = "key-image";
        img.src = image;
        img.alt = "";
        button.append(img);
      }
      const text = document.createElement("span");
      text.className = "key-label";
      text.textContent = label;
      button.append(text);
      if (typeof key === "object" && key.sub) {
        const sub = document.createElement("small");
        sub.textContent = key.sub;
        sub.style.cssText = "position:absolute;bottom:4px;right:5px;font-size:7px;opacity:.5";
        button.append(sub);
      }
      button.addEventListener("click", () => {
        if ($("#preview-mode").classList.contains("active")) {
          animateKey(button);
          playSound();
          return;
        }
        project.selectedKey = keyId;
        $("#canvas-hint").textContent = `已选中「${label}」，可在右侧调整`;
        renderKeyboard();
        renderSettings();
      });
      rowElement.append(button);
    });
    rows.append(rowElement);
  });
  $("#layout-title").textContent = project.layout === "26" ? "26 键" : "九宫格";
  $("#layout-select").value = project.layout;
  renderStickers();
}

function animateKey(button) {
  if (project.effect === "none") return;
  if (project.effect === "glow") {
    button.classList.add("glowing");
    setTimeout(() => button.classList.remove("glowing"), 220);
    return;
  }
  button.classList.add("pressed");
  setTimeout(() => button.classList.remove("pressed"), 140);
}

function renderStickers() {
  const layer = $("#sticker-layer");
  layer.replaceChildren();
  project.stickers.forEach((sticker, index) => {
    const item = document.createElement("div");
    item.className = "sticker";
    item.style.left = `${sticker.x}%`;
    item.style.top = `${sticker.y}%`;
    item.setAttribute("aria-label", "拖动贴纸");
    item.dataset.index = index;
    if (sticker.image) {
      const img = document.createElement("img");
      img.src = sticker.image;
      img.alt = "装饰贴纸";
      img.style.cssText = "width:100%;height:100%;object-fit:contain;pointer-events:none";
      item.append(img);
    } else {
      item.textContent = sticker.emoji || "🌷";
    }
    item.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      item.setPointerCapture(event.pointerId);
      const rect = $("#keyboard-stage").getBoundingClientRect();
      const move = (moveEvent) => {
        sticker.x = Math.min(92, Math.max(0, ((moveEvent.clientX - rect.left) / rect.width) * 100));
        sticker.y = Math.min(87, Math.max(0, ((moveEvent.clientY - rect.top) / rect.height) * 100));
        item.style.left = `${sticker.x}%`;
        item.style.top = `${sticker.y}%`;
      };
      item.addEventListener("pointermove", move);
      item.addEventListener("pointerup", () => {
        item.removeEventListener("pointermove", move);
        markChanged();
      }, { once: true });
    });
    layer.append(item);
  });
}

function settingRow(label, control, value = "") {
  const row = document.createElement("label");
  row.className = "setting-row";
  const title = document.createElement("span");
  title.textContent = label;
  row.append(title, control);
  if (value) {
    const valueNode = document.createElement("span");
    valueNode.className = "setting-value";
    valueNode.textContent = value;
    row.append(valueNode);
  }
  return row;
}

function colorInput(value, onChange) {
  const input = document.createElement("input");
  input.type = "color";
  input.value = value;
  input.addEventListener("input", () => onChange(input.value));
  return input;
}

function rangeInput(min, max, value, onChange, suffix = "") {
  const wrap = document.createElement("div");
  wrap.style.cssText = "display:grid;grid-template-columns:1fr 38px;align-items:center;gap:8px";
  const input = document.createElement("input");
  input.type = "range";
  input.min = min;
  input.max = max;
  input.value = value;
  const output = document.createElement("span");
  output.className = "setting-value";
  output.textContent = `${value}${suffix}`;
  input.addEventListener("input", () => {
    output.textContent = `${input.value}${suffix}`;
    onChange(Number(input.value));
  });
  wrap.append(input, output);
  return wrap;
}

function applyProjectStyle() {
  const canvas = $("#design-canvas");
  canvas.style.backgroundColor = project.backgroundColor;
  if (project.backgroundImage) {
    canvas.style.backgroundImage = `linear-gradient(#fff4f888,#fff4f888),url("${project.backgroundImage}")`;
    canvas.classList.add("has-background");
  } else {
    canvas.style.backgroundImage = "";
    canvas.classList.remove("has-background");
  }
}

function renderSettings() {
  if (typeof project.sound !== "string") project.sound = "soft";
  const panel = $("#settings-panel");
  panel.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "settings-heading";
  const title = document.createElement("h3");
  const reset = document.createElement("button");
  reset.textContent = "恢复默认";
  reset.addEventListener("click", resetPanel);
  heading.append(title, reset);
  panel.append(heading);
  const changed = (callback) => (value) => {
    const nextValue = value instanceof Event ? value.currentTarget.value : value;
    snapshot();
    callback(nextValue);
    applyProjectStyle();
    renderKeyboard();
    renderSettings();
    markChanged();
  };
  const tab = project.activePanel;
  const background = tab === "background";
  const key = tab === "key";
  const text = tab === "text";
  const effect = tab === "effect";
  title.textContent = background ? "大背景设置" : key ? "按键样式" : text ? "文字与字体" : effect ? "点击效果" : "键盘声音";
  if (background) {
    panel.append(
      settingRow("背景颜色", colorInput(project.backgroundColor, changed((value) => { project.backgroundColor = value; }))),
      settingRow("背景图片", actionButton(project.backgroundImage ? "替换背景图片" : "上传背景图片", () => $("#asset-files").click())),
      settingRow("整体透明度", rangeInput(25, 100, project.keyOpacity, changed((value) => { project.keyOpacity = value; }), "%")),
    );
    if (project.backgroundImage) {
      panel.append(settingRow("当前背景", actionButton("移除背景图片", changed(() => { project.backgroundImage = null; }))));
    }
  } else if (key) {
    const swatches = document.createElement("div");
    swatches.className = "swatch-row";
    ["#ffffff", "#f7e8ee", "#d9e8e4", "#e7e1f3", "#f4e5cf"].forEach((color) => {
      const button = document.createElement("button");
      button.className = "swatch";
      button.style.background = color;
      button.title = color;
      button.addEventListener("click", changed((value) => { project.keyBackground = value; }));
      swatches.append(button);
    });
    panel.append(
      settingRow("按键颜色", colorInput(project.keyBackground, changed((value) => { project.keyBackground = value; }))),
      settingRow("文字颜色", colorInput(project.keyColor, changed((value) => { project.keyColor = value; }))),
      settingRow("快捷配色", swatches),
      settingRow("按键圆角", rangeInput(0, 24, project.keyRadius, changed((value) => { project.keyRadius = value; }), " px")),
      settingRow("按键透明度", rangeInput(30, 100, project.keyOpacity, changed((value) => { project.keyOpacity = value; }), "%")),
      settingRow("立体阴影", colorInput(project.keyShadow, changed((value) => { project.keyShadow = value; }))),
      settingRow("按键底图", actionButton("使用选中图片", () => applyImageToKey())),
    );
  } else if (text) {
    const font = document.createElement("select");
    [["Noto Sans SC", "清爽黑体"], ["serif", "温柔宋体"], ["cursive", "手写风格"]].forEach(([value, name]) => {
      const option = new Option(name, value);
      font.add(option);
    });
    font.value = project.font;
    font.addEventListener("change", changed((value) => { project.font = value; }));
    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.maxLength = 30;
    textInput.value = project.text;
    textInput.addEventListener("change", changed((value) => { project.text = value; updateSuggestions(); }));
    panel.append(
      settingRow("键盘文案", textInput),
      settingRow("搭配字体", font),
      settingRow("字体颜色", colorInput(project.keyColor, changed((value) => { project.keyColor = value; }))),
      settingRow("添加文字贴纸", actionButton("添加「你好」", () => addSticker({ emoji: "你好" }))),
    );
  } else if (effect) {
    const toggle = document.createElement("select");
    [["pop", "轻盈弹跳"], ["glow", "柔和高亮"], ["none", "关闭效果"]].forEach(([value, name]) => toggle.add(new Option(name, value)));
    toggle.value = project.effect || "pop";
    toggle.addEventListener("change", changed((value) => { project.effect = value; }));
    panel.append(
      settingRow("按键反馈", toggle),
      settingRow("试试效果", actionButton("点按键盘上的按键", () => { $("#preview-mode").click(); showToast("现在点按键盘，试试按键反馈"); })),
      settingRow("提示", makeNote("切换到「试打」模式后，可在画布中体验点击反馈。")),
    );
  } else {
    const sound = document.createElement("select");
    [["soft", "棉花糖 · 轻柔"], ["wood", "木质 · 清脆"], ["bubble", "泡泡 · 灵动"], ["off", "关闭音效"]].forEach(([value, name]) => sound.add(new Option(name, value)));
    project.assets.filter((asset) => asset.type === "audio").forEach((asset) => {
      sound.add(new Option(`我的音效 · ${asset.name}`, `custom:${asset.id}`));
    });
    if (project.sound.startsWith("custom:") && !project.assets.some((asset) => `custom:${asset.id}` === project.sound)) {
      project.sound = "soft";
    }
    sound.value = project.sound;
    sound.addEventListener("change", changed((value) => { project.sound = value; }));
    panel.append(
      settingRow("打字音效", sound),
      settingRow("试听音效", actionButton("▶ 播放试听", () => playSound())),
      settingRow("上传音效", actionButton("选择音频文件", () => $("#asset-files").click())),
      settingRow("说明", makeNote("自定义音效会转换为 AIFF 并写入 BDI；当前每套皮肤导出一个按键音效。")),
    );
  }
  $$(".panel-tab").forEach((button) => button.classList.toggle("active", button.dataset.panel === tab));
}

function actionButton(label, action) {
  const button = document.createElement("button");
  button.className = "sound-button";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function makeNote(content) {
  const element = document.createElement("span");
  element.textContent = content;
  element.style.cssText = "font-size:11px;line-height:1.6;color:#9a8b92";
  return element;
}

function resetPanel() {
  snapshot();
  if (project.activePanel === "background") {
    project.backgroundColor = "#f4e3eb";
    project.backgroundImage = null;
  } else if (project.activePanel === "key") {
    project.keyColor = "#383438";
    project.keyBackground = "#ffffff";
    project.keyRadius = 11;
    project.keyOpacity = 100;
    project.keyShadow = "#d7d2d4";
  } else if (project.activePanel === "text") {
    project.font = "Noto Sans SC";
    project.text = "你好 · 创作 · 灵感";
    updateSuggestions();
  } else if (project.activePanel === "sound") {
    project.sound = "soft";
  } else {
    project.effect = "pop";
  }
  applyProjectStyle();
  renderKeyboard();
  renderSettings();
  markChanged();
}

function updateSuggestions() {
  const values = project.text.split(/[·|,，\s]+/).filter(Boolean);
  ["#suggestion-one", "#suggestion-two", "#suggestion-three"].forEach((selector, index) => {
    $(selector).textContent = values[index] || ["你好", "创作", "灵感"][index];
  });
}

function addSticker(sticker = {}) {
  snapshot();
  const newSticker = { x: 38 + Math.random() * 22, y: 30 + Math.random() * 22, ...sticker };
  project.stickers.push(newSticker);
  renderStickers();
  markChanged();
  showToast("贴纸已添加，可在键盘上拖动它");
}

function renderAssets() {
  const grid = $("#asset-grid");
  grid.replaceChildren();
  const assets = project.assets.filter((asset) => assetFilter === "all"
    || (assetFilter === "sound"
      ? asset.type === "audio"
      : asset.type !== "audio" && asset.kind === assetFilter));
  $("#asset-count").textContent = project.assets.length;
  if (!assets.length) {
    const empty = document.createElement("div");
    empty.className = "empty-assets";
    empty.textContent = project.assets.length ? "此分类还没有素材" : "上传图片，或点「加个贴纸」开始装饰";
    grid.append(empty);
  }
  assets.forEach((asset) => {
    const card = document.createElement("button");
    card.className = `asset-card${activeAsset === asset.id ? " selected" : ""}`;
    card.title = asset.name;
    if (asset.type === "image") {
      const img = document.createElement("img");
      img.src = asset.data;
      img.alt = asset.name;
      card.append(img);
    } else if (asset.type === "audio") {
      const icon = document.createElement("span");
      icon.className = "asset-emoji";
      icon.textContent = "♫";
      card.append(icon);
    } else {
      const emoji = document.createElement("span");
      emoji.className = "asset-emoji";
      emoji.textContent = asset.emoji;
      card.append(emoji);
    }
    const name = document.createElement("small");
    name.textContent = asset.name;
    card.append(name);
    card.addEventListener("click", () => {
      activeAsset = asset.id;
      renderAssets();
    });
    grid.append(card);
  });
  const selected = currentAsset();
  if (selected) {
    const isAudio = selected.type === "audio";
    $("#selected-asset-name").textContent = selected.name;
    $("#asset-kind").value = isAudio ? "sound" : selected.kind || "sticker";
    $("#asset-kind").disabled = isAudio;
    $("#apply-background").disabled = isAudio;
    $("#apply-sticker").disabled = isAudio;
    $("#apply-key-image").disabled = isAudio;
    $("#preview-asset-sound").hidden = !isAudio;
    $("#rename-asset").hidden = false;
    $("#asset-helper").textContent = isAudio
      ? "音效素材可在右侧「声音」设置中试听，并随 BDI 皮肤包导出。"
      : "未选中按键时，背景将应用于整套键盘。也可以先点一颗键，再添加图片。";
  } else {
    activeAsset = null;
    $("#selected-asset-name").textContent = "还没有选中素材";
    $("#rename-asset").hidden = true;
    $("#asset-kind").disabled = false;
    $("#apply-background").disabled = false;
    $("#apply-sticker").disabled = false;
    $("#apply-key-image").disabled = false;
    $("#preview-asset-sound").hidden = true;
    $("#asset-helper").textContent = "未选中按键时，背景将应用于整套键盘。也可以先点一颗键，再添加图片。";
  }
}

function currentAsset() {
  return project.assets.find((asset) => asset.id === activeAsset);
}

function addMediaAssets(files) {
  const fileList = [...files];
  if (fileList.some((file) => !file.type.startsWith("image/") && !file.type.startsWith("audio/"))) {
    showToast("仅支持图片和音频文件");
  }
  fileList.forEach((file) => {
    if (file.type.startsWith("image/") || file.type.startsWith("audio/")) {
      const reader = new FileReader();
      reader.onload = () => {
        snapshot();
        const isAudio = file.type.startsWith("audio/");
        const asset = {
          id: crypto.randomUUID(),
          name: file.name,
          type: isAudio ? "audio" : "image",
          mime: file.type,
          data: reader.result,
          kind: isAudio ? "sound" : "sticker",
        };
        project.assets.push(asset);
        activeAsset = asset.id;
        if (isAudio) project.sound = `custom:${asset.id}`;
        renderAssets();
        renderSettings();
        markChanged();
        showToast(isAudio ? "音效已添加，可在右侧试听并随 BDI 导出" : "图片素材已添加");
      };
      reader.readAsDataURL(file);
    }
  });
}

function applyAsset(kind) {
  const asset = currentAsset();
  if (!asset) {
    showToast("请先在素材区选择一张图片");
    return;
  }
  if (asset.type === "audio") {
    showToast("音效请在「声音」设置中试听和选择");
    return;
  }
  if (asset.type !== "image") {
    addSticker({ emoji: asset.emoji });
    return;
  }
  snapshot();
  if (kind === "background") {
    project.backgroundImage = asset.data;
    asset.kind = "background";
    showToast("已将图片设为大背景");
  } else if (kind === "key") {
    if (!project.selectedKey || project.selectedKey === "all") {
      showToast("先在画布上选中一颗按键，再添加图片");
      return;
    }
    project.keyImages[project.selectedKey] = asset.data;
    showToast("图片已应用到选中的按键");
  } else {
    addSticker({ image: asset.data });
    return;
  }
  applyProjectStyle();
  renderKeyboard();
  renderAssets();
  markChanged();
}

function applyImageToKey() {
  applyAsset("key");
}

function handleFiles(files) {
  const selected = currentAsset();
  const file = [...files].find((item) => selected?.type === "audio"
    ? item.type.startsWith("audio/") : item.type.startsWith("image/"));
  if (replaceAssetRequested && file && selected) {
    const reader = new FileReader();
    reader.onload = () => {
      const asset = currentAsset();
      if (!asset) return;
      snapshot();
      asset.data = reader.result;
      asset.name = file.name;
      asset.type = file.type.startsWith("audio/") ? "audio" : "image";
      asset.mime = file.type;
      if (asset.type === "audio") {
        asset.kind = "sound";
        project.sound = `custom:${asset.id}`;
      } else if (asset.kind === "background") {
        project.backgroundImage = reader.result;
      }
      renderAssets();
      renderSettings();
      applyProjectStyle();
      markChanged();
      showToast("素材已替换");
    };
    reader.readAsDataURL(file);
  } else {
    addMediaAssets(files);
  }
  replaceAssetRequested = false;
}

function updateProjectName() {
  project.name = $("#project-name").value.trim() || "未命名设计";
  markChanged();
}

function saveProject(download = true) {
  project.name = $("#project-name").value.trim() || "未命名设计";
  let stored = true;
  try {
    localStorage.setItem("keycanvas-project", JSON.stringify(project));
    $("#save-state").textContent = "已保存到此浏览器";
  } catch {
    stored = false;
    $("#save-state").textContent = "自动保存失败";
  }
  if (download) downloadData(`${safeName(project.name)}.keycanvas.json`, JSON.stringify(project, null, 2), "application/json");
  showToast(download
    ? stored ? "设计已保存，并下载工程文件" : "工程文件已下载，但浏览器存储空间不足，无法自动保存"
    : stored ? "设计已保存到此浏览器" : "浏览器存储空间不足，未能自动保存");
}

function safeName(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 40) || "keycanvas-design";
}

function downloadData(filename, data, mime) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: mime }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function renderPreviewCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = project.layout === "26" ? 690 : 750;
  const context = canvas.getContext("2d");
  context.fillStyle = project.backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (project.backgroundImage) {
    const image = await loadImage(project.backgroundImage);
    context.globalAlpha = 0.38;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    context.globalAlpha = 1;
  }
  context.fillStyle = "#fff";
  context.shadowColor = "#6849571d";
  context.shadowBlur = 30;
  context.shadowOffsetY = 18;
  roundRect(context, 70, 80, 940, canvas.height - 160, 28);
  context.fill();
  context.shadowColor = "transparent";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#776970";
  context.font = `500 27px "${project.font}", sans-serif`;
  const suggestions = project.text.split(/[·|,，\s]+/).filter(Boolean);
  [180, 400, 640, 860].forEach((x, index) => {
    context.fillText(index ? suggestions[index - 1] || ["你好", "创作", "灵感"][index - 1] : "⌘", x, 125);
  });
  const rows = keyRows[project.layout];
  const keyAreaTop = 170;
  const keyAreaHeight = canvas.height - 265;
  const rowGap = 11;
  const rowHeight = Math.min(93, (keyAreaHeight - rowGap * (rows.length - 1)) / rows.length);
  for (const [rowIndex, row] of rows.entries()) {
    const gap = project.layout === "26" ? 8 : 13;
    const widths = row.map((key) => (typeof key === "object" && key.space ? 2.7 : typeof key === "object" && key.wide ? 1.55 : 1));
    const totalUnits = widths.reduce((sum, width) => sum + width, 0);
    const availableWidth = project.layout === "26" ? 860 : 500;
    const keyWidth = (availableWidth - gap * (row.length - 1)) / totalUnits;
    let x = (canvas.width - availableWidth) / 2;
    const y = keyAreaTop + rowIndex * (rowHeight + rowGap);
    for (const [keyIndex, key] of row.entries()) {
      const width = keyWidth * widths[keyIndex];
      const radius = Math.max(0, Math.min(32, project.keyRadius * 2.4));
      context.globalAlpha = project.keyOpacity / 100;
      context.fillStyle = project.keyShadow;
      roundRect(context, x, y + 7, width, rowHeight, radius);
      context.fill();
      context.fillStyle = project.keyBackground;
      roundRect(context, x, y, width, rowHeight, radius);
      context.fill();
      const keyImage = project.keyImages[`${rowIndex}-${keyIndex}-${getKeyLabel(key)}`];
      if (keyImage) {
        const image = await loadImage(keyImage);
        context.save();
        roundRect(context, x, y, width, rowHeight, radius);
        context.clip();
        context.drawImage(image, x, y, width, rowHeight);
        context.restore();
      }
      context.globalAlpha = 1;
      context.fillStyle = project.keyColor;
      context.font = `${typeof key === "object" && key.special ? "500 22px" : "600 34px"} "${project.font}", sans-serif`;
      context.fillText(getKeyLabel(key), x + width / 2, y + rowHeight / 2);
      x += width + gap;
    }
  }
  for (const sticker of project.stickers) {
    if (sticker.image) {
      const image = await loadImage(sticker.image);
      const size = 68;
      context.drawImage(image, (sticker.x / 100) * canvas.width, keyAreaTop + (sticker.y / 100) * keyAreaHeight, size, size);
    } else {
      context.font = '56px "Noto Sans SC", sans-serif';
      context.fillText(sticker.emoji || "🌷", (sticker.x / 100) * canvas.width + 28, keyAreaTop + (sticker.y / 100) * keyAreaHeight + 28);
    }
  }
  return canvas;
}

async function downloadPreview() {
  const canvas = await renderPreviewCanvas();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) {
    showToast("效果图生成失败，请重试");
    return;
  }
  downloadData(`${safeName(project.name)}-preview.png`, blob, "image/png");
  showToast("键盘效果图已下载");
}

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片加载失败，无法生成效果图"));
    image.src = source;
  });
}

async function exportBdi() {
  try {
    const bytes = await window.KeyCanvasBdi.create(project, keyRows);
    downloadData(`${safeName(project.name)}.bdi`, new Blob([bytes], { type: "application/zip" }), "application/zip");
    showToast("iOS BDI 皮肤包已导出；请在百度输入法中验证安装效果");
  } catch (error) {
    showToast(error.message || "BDI 皮肤包生成失败");
  }
}

function openProjectFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const incoming = parsed.project || parsed;
      if (!incoming || !["26", "9"].includes(incoming.layout) || !Array.isArray(incoming.assets)) {
        throw new Error("这不是有效的 KeyCanvas 工程文件");
      }
      project = { ...defaultProject(), ...incoming };
      $("#project-name").value = project.name || "未命名设计";
      activeAsset = null;
      renderAll();
      saveProject(false);
    } catch (error) {
      showToast(error.message || "无法打开此工程文件");
    }
  };
  reader.readAsText(file);
}

function renderAll() {
  $("#project-name").value = project.name;
  applyProjectStyle();
  updateSuggestions();
  renderKeyboard();
  renderAssets();
  renderSettings();
}

function playSound() {
  if (project.sound === "off") return;
  if (project.sound.startsWith("custom:")) {
    const soundId = project.sound.slice("custom:".length);
    const asset = project.assets.find((item) => item.id === soundId && item.type === "audio");
    if (!asset) {
      showToast("找不到已选音效，请重新上传或选择");
      return;
    }
    currentAudio?.pause();
    currentAudio = new Audio(asset.data);
    currentAudio.currentTime = 0;
    currentAudio.play().catch(() => showToast("此音频无法播放，请尝试 WAV、MP3 或 AIFF 格式"));
    return;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    showToast("当前浏览器不支持音效试听");
    return;
  }
  audioContext ||= new AudioContextClass();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  const presets = { soft: [660, 0.045], wood: [930, 0.06], bubble: [520, 0.09] };
  const [frequency, duration] = presets[project.sound] || presets.soft;
  oscillator.type = project.sound === "wood" ? "triangle" : "sine";
  oscillator.frequency.setValueAtTime(frequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.72, now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.13, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

$("#layout-select").addEventListener("change", (event) => {
  snapshot();
  project.layout = event.target.value;
  project.selectedKey = null;
  renderKeyboard();
  markChanged();
});
$$(".panel-tab").forEach((button) => button.addEventListener("click", () => {
  project.activePanel = button.dataset.panel;
  renderSettings();
}));
$$(".asset-tab").forEach((button) => button.addEventListener("click", () => {
  assetFilter = button.dataset.filter;
  $$(".asset-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
  renderAssets();
}));
$("#project-name").addEventListener("change", updateProjectName);
$("#save-button").addEventListener("click", () => saveProject(true));
$("#export-button").addEventListener("click", exportBdi);
$("#open-button").addEventListener("click", () => $("#project-file").click());
$("#project-file").addEventListener("change", (event) => {
  if (event.target.files[0]) openProjectFile(event.target.files[0]);
  event.target.value = "";
});
$("#new-button").addEventListener("click", () => {
  if (!confirm("新建设计会清空当前未保存的修改，确定继续吗？")) return;
  project = defaultProject();
  activeAsset = null;
  undoStack = [];
  renderAll();
  markChanged();
});
$("#upload-button").addEventListener("click", () => $("#asset-files").click());
$("#asset-files").addEventListener("change", (event) => {
  handleFiles(event.target.files);
  event.target.value = "";
});
$("#apply-background").addEventListener("click", () => applyAsset("background"));
$("#apply-sticker").addEventListener("click", () => applyAsset("sticker"));
$("#apply-key-image").addEventListener("click", applyImageToKey);
$("#asset-kind").addEventListener("change", (event) => {
  const asset = currentAsset();
  if (!asset) return;
  if (asset.type === "audio") return;
  asset.kind = event.target.value;
  renderAssets();
  markChanged();
});
$("#add-sticker").addEventListener("click", () => {
  const emojis = ["🌷", "🐰", "☁️", "🍓", "✨", "🌙", "🧸", "🎀"];
  const emoji = emojis[Math.floor(Math.random() * emojis.length)];
  const asset = { id: crypto.randomUUID(), name: `贴纸 ${emoji}`, type: "emoji", emoji, kind: "sticker" };
  project.assets.push(asset);
  activeAsset = asset.id;
  addSticker({ emoji });
  renderAssets();
});
$("#delete-asset").addEventListener("click", () => {
  if (!activeAsset) return showToast("请先选择一个素材");
  if (project.sound === `custom:${activeAsset}`) project.sound = "soft";
  project.assets = project.assets.filter((asset) => asset.id !== activeAsset);
  activeAsset = null;
  renderAssets();
  renderSettings();
  markChanged();
});
$("#rename-asset").addEventListener("click", () => {
  const asset = currentAsset();
  if (!asset) return;
  const name = prompt("给素材起个名字", asset.name);
  if (name?.trim()) {
    asset.name = name.trim();
    renderAssets();
    markChanged();
  }
});
$("#replace-image").addEventListener("click", () => {
  if (!currentAsset()) return showToast("请先选择要替换的素材");
  replaceAssetRequested = true;
  $("#asset-files").click();
});
$("#preview-asset-sound").addEventListener("click", () => {
  const asset = currentAsset();
  if (!asset || asset.type !== "audio") return;
  project.sound = `custom:${asset.id}`;
  playSound();
  renderSettings();
  markChanged();
});
$("#remove-background").addEventListener("click", () => {
  showToast("纯色背景移除功能还在制作中");
});
$("#select-all").addEventListener("click", () => {
  project.selectedKey = "all";
  $("#canvas-hint").textContent = "已选择全部按键";
  renderKeyboard();
});
$("#clear-selection").addEventListener("click", () => {
  project.selectedKey = null;
  $("#canvas-hint").textContent = "点击一颗键，开始设计它";
  renderKeyboard();
  renderSettings();
});
$("#undo-button").addEventListener("click", () => {
  const previous = undoStack.pop();
  if (!previous) return showToast("没有可以撤销的操作");
  project = JSON.parse(previous);
  renderAll();
  markChanged();
  showToast("已撤销上一步调整");
});
$("#edit-mode").addEventListener("click", () => {
  $("#edit-mode").classList.add("active");
  $("#preview-mode").classList.remove("active");
  $("#test-input-wrap").hidden = true;
  $("#canvas-hint").textContent = "点击一颗键，开始设计它";
});
$("#preview-mode").addEventListener("click", () => {
  $("#preview-mode").classList.add("active");
  $("#edit-mode").classList.remove("active");
  $("#test-input-wrap").hidden = false;
  $("#canvas-hint").textContent = "试打模式 · 点按键盘体验效果";
});
$("#clear-test").addEventListener("click", () => { $("#test-input").value = ""; });
$("#test-input").addEventListener("input", playSound);
$("#help-button").addEventListener("click", () => $("#help-dialog").showModal());
$("#close-help").addEventListener("click", () => $("#help-dialog").close());
$("#help-dialog").addEventListener("click", (event) => {
  if (event.target === $("#help-dialog")) $("#help-dialog").close();
});
$("#download-preview").addEventListener("click", () => {
  downloadPreview().catch((error) => showToast(error.message || "效果图生成失败"));
});
const savedProject = localStorage.getItem("keycanvas-project");
if (savedProject) {
  try {
    const parsed = JSON.parse(savedProject);
    project = { ...defaultProject(), ...parsed };
    if (typeof project.sound !== "string") project.sound = "soft";
  } catch {
    localStorage.removeItem("keycanvas-project");
  }
}
renderAll();
