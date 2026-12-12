(() => {
  const encoder = new TextEncoder();
  const tileWidth = 128;
  const tileHeight = 96;
  const atlasColumns = 8;
  const layoutSpecs = [
    { layout: "26", filename: "en_26.ini", backgroundStyle: 147, keyStyle: 200, textStyle: 300 },
    { layout: "9", filename: "py_9.ini", backgroundStyle: 147, keyStyle: 240, textStyle: 340 },
  ];

  function keyLabel(key) {
    return typeof key === "string" ? key : key.label;
  }

  function keyWidths(key) {
    if (typeof key !== "object") return 1;
    if (key.space) return 3.2;
    if (key.wide) return 1.8;
    return 1;
  }

  function keyFunction(key) {
    const label = keyLabel(key);
    if (label === "⌫") return "F36";
    if (label === "空格") return "F38";
    if (label === "发送") return "F39";
    if (label === "中 / 英") return "F62";
    if (label === "符") return "F16";
    if (label === "⇧" || label === "123") return "F15";
    return label.length === 1 && /[A-Z]/i.test(label) ? label.toLowerCase() : label;
  }

  function keyId(rowIndex, keyIndex, key) {
    return `${rowIndex}-${keyIndex}-${keyLabel(key)}`;
  }

  function layoutKeys(rows, layout) {
    const rowHeight = 432 / rows.length;
    const gap = layout === "26" ? 5 : 6;
    const records = [];
    rows.forEach((row, rowIndex) => {
      const weights = row.map(keyWidths);
      const availableWidth = 640 - gap * (row.length - 1);
      const unitWidth = availableWidth / weights.reduce((sum, weight) => sum + weight, 0);
      let x = 0;
      row.forEach((key, keyIndex) => {
        const width = Math.round(unitWidth * weights[keyIndex]);
        const right = keyIndex === row.length - 1 ? 640 : x + width;
        records.push({
          key,
          keyId: keyId(rowIndex, keyIndex, key),
          x,
          y: Math.round(rowIndex * rowHeight),
          width: right - x,
          height: Math.ceil(rowHeight),
        });
        x = right + gap;
      });
    });
    return records;
  }

  function roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("BDI 导出失败：素材图片无法读取"));
      image.src = source;
    });
  }

  function canvasBytes(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          reject(new Error("BDI 导出失败：无法生成皮肤图片"));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, "image/png");
    });
  }

  async function renderPanel(project) {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 432;
    const context = canvas.getContext("2d");
    context.fillStyle = project.backgroundColor || "#f4e3eb";
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (project.backgroundImage) {
      const image = await loadImage(project.backgroundImage);
      const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      context.globalAlpha = 0.6;
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      context.globalAlpha = 1;
    }
    for (const sticker of project.stickers || []) {
      if (sticker.image) {
        const image = await loadImage(sticker.image);
        const size = 68;
        context.drawImage(image, sticker.x * 6.4, sticker.y * 4.32, size, size);
      } else {
        context.font = `48px "${project.font || "sans-serif"}", sans-serif`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(sticker.emoji || "🌷", sticker.x * 6.4 + 24, sticker.y * 4.32 + 24);
      }
    }
    return canvasBytes(canvas);
  }

  async function renderAtlas(records, project, type) {
    const columns = atlasColumns;
    const rows = Math.ceil(records.length / columns);
    const canvas = document.createElement("canvas");
    canvas.width = columns * tileWidth;
    canvas.height = rows * tileHeight;
    const context = canvas.getContext("2d");
    for (const [index, record] of records.entries()) {
      const x = (index % columns) * tileWidth;
      const y = Math.floor(index / columns) * tileHeight;
      if (type === "keys") {
        const radius = Math.min(28, Math.max(0, (project.keyRadius || 0) * 1.6));
        context.save();
        context.globalAlpha = Math.max(0.3, Math.min(1, (project.keyOpacity || 100) / 100));
        if (project.keyImages?.[record.keyId]) {
          const image = await loadImage(project.keyImages[record.keyId]);
          roundRect(context, x + 3, y + 3, tileWidth - 6, tileHeight - 8, radius);
          context.clip();
          context.drawImage(image, x + 3, y + 3, tileWidth - 6, tileHeight - 8);
        } else {
          context.fillStyle = project.keyShadow || "#d7d2d4";
          roundRect(context, x + 5, y + 8, tileWidth - 10, tileHeight - 12, radius);
          context.fill();
          context.fillStyle = project.keyBackground || "#ffffff";
          roundRect(context, x + 5, y + 3, tileWidth - 10, tileHeight - 12, radius);
          context.fill();
        }
        context.restore();
      } else {
        const key = record.key;
        const label = keyLabel(key);
        const special = typeof key === "object" && key.special;
        context.fillStyle = project.keyColor || "#383438";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.font = `${special ? 22 : 42}px "${project.font || "Noto Sans SC"}", sans-serif`;
        context.fillText(label, x + tileWidth / 2, y + (key.sub ? 39 : tileHeight / 2), tileWidth - 8);
        if (key.sub) {
          context.font = `12px "${project.font || "Noto Sans SC"}", sans-serif`;
          context.textAlign = "right";
          context.fillText(key.sub, x + tileWidth - 9, y + tileHeight - 12, tileWidth - 18);
        }
      }
    }
    const tileName = type === "keys" ? "keys" : "glyphs";
    const tileFile = `[GLOBAL]\r\nUSE_ALPHA=2\r\nTILE_NUM=${records.length}\r\n\r\n${records.map((_, index) => {
      const x = (index % columns) * tileWidth;
      const y = Math.floor(index / columns) * tileHeight;
      return `[IMG${index + 1}]\r\nSOURCE_RECT=${x},${y},${tileWidth},${tileHeight}\r\n`;
    }).join("\r\n")}`;
    return { name: tileName, png: await canvasBytes(canvas), til: tileFile };
  }

  function iniLayout(spec, records) {
    const lines = [
      "[INPUT]", "BACK_STYLE=165", "FORE_STYLE=176", "PADDING=0,0,0,0", "POS=0,0", "",
      "[CAND]", "VIEW_RECT=0,0,640,80", "LAYOUT_NAME=cand", "TYPE=2", "",
      "[PANEL]", `BACK_STYLE=${spec.backgroundStyle}`, "SIZE=640,432", "NO_BLUR=0",
      `KEY_NUM=${records.length}`, "TIP_NUM=0", "BAR_H=0", "",
    ];
    records.forEach((record, index) => {
      const id = index + 1;
      const center = keyFunction(record.key);
      const label = keyLabel(record.key);
      lines.push(`[KEY${id}]`, `BACK_STYLE=${spec.keyStyle + index}`, `FORE_STYLE=${spec.textStyle + index}`,
        `VIEW_RECT=${record.x},${record.y},${record.width},${record.height}`, `CENTER=${center}`);
      if (label.length === 1 && /[A-Z]/i.test(label)) lines.push(`DOWN=${label.toUpperCase()}`);
      if (typeof record.key === "object" && record.key.sub) lines.push(`SHOW=${label}`);
      lines.push("");
    });
    return `${lines.join("\r\n")}\r\n`;
  }

  function styleSheet(records26, records9) {
    const lines = [
      "[GLOBAL]", `STYLE_NUM=${4 + 2 * (records26.length + records9.length)}`, "",
      "[STYLE147]", "NM_IMG=panel,1", "HL_IMG=panel,1", "",
      "[STYLE165]", "NM_IMG=panel,1", "HL_IMG=panel,1", "",
      "[STYLE176]", "NM_COLOR=ff383438", "FONT_CLEARTYPE=1", "FONT_SIZE=16", "",
      "[STYLE177]", "NM_COLOR=ff383438", "HL_COLOR=ffffffff", "FONT_CLEARTYPE=1", "FONT_SIZE=16", "",
    ];
    const addStyles = (records, keyBase, textBase, tileOffset) => {
      records.forEach((_, index) => {
        const tile = tileOffset + index + 1;
        lines.push(`[STYLE${keyBase + index}]`, `NM_IMG=keys,${tile}`, `HL_IMG=keys,${tile}`, "");
        lines.push(`[STYLE${textBase + index}]`, `NM_IMG=glyphs,${tile}`, `HL_IMG=glyphs,${tile}`, "");
      });
    };
    addStyles(records26, 200, 300, 0);
    addStyles(records9, 240, 340, records26.length);
    return `${lines.join("\r\n")}\r\n`;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function u16(view, offset, value) {
    view.setUint16(offset, value, true);
  }

  function u32(view, offset, value) {
    view.setUint32(offset, value >>> 0, true);
  }

  function join(parts) {
    const size = parts.reduce((total, part) => total + part.length, 0);
    const result = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }

  function zipStore(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const directories = new Set();
    for (const name of Object.keys(files)) {
      const segments = name.split("/");
      for (let index = 1; index < segments.length; index++) {
        directories.add(`${segments.slice(0, index).join("/")}/`);
      }
    }
    const names = [...[...directories].sort(), ...Object.keys(files)];
    for (const name of names) {
      const filename = encoder.encode(name);
      const data = files[name] || new Uint8Array();
      const checksum = crc32(data);
      const local = new Uint8Array(30 + filename.length);
      const localView = new DataView(local.buffer);
      u32(localView, 0, 0x04034b50);
      u16(localView, 4, 20);
      u16(localView, 6, 0x0800);
      u16(localView, 8, 0);
      u16(localView, 10, 0);
      u16(localView, 12, 0x0021);
      u32(localView, 14, checksum);
      u32(localView, 18, data.length);
      u32(localView, 22, data.length);
      u16(localView, 26, filename.length);
      u16(localView, 28, 0);
      local.set(filename, 30);
      localParts.push(local, data);

      const central = new Uint8Array(46 + filename.length);
      const centralView = new DataView(central.buffer);
      u32(centralView, 0, 0x02014b50);
      u16(centralView, 4, 20);
      u16(centralView, 6, 20);
      u16(centralView, 8, 0x0800);
      u16(centralView, 10, 0);
      u16(centralView, 12, 0);
      u16(centralView, 14, 0x0021);
      u32(centralView, 16, checksum);
      u32(centralView, 20, data.length);
      u32(centralView, 24, data.length);
      u16(centralView, 28, filename.length);
      u16(centralView, 30, 0);
      u16(centralView, 32, 0);
      u16(centralView, 34, 0);
      u16(centralView, 36, 0);
      u32(centralView, 38, name.endsWith("/") ? 0x10 : 0);
      u32(centralView, 42, offset);
      central.set(filename, 46);
      centralParts.push(central);
      offset += local.length + data.length;
    }
    const centralDirectory = join(centralParts);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    u32(endView, 0, 0x06054b50);
    u16(endView, 4, 0);
    u16(endView, 6, 0);
    u16(endView, 8, names.length);
    u16(endView, 10, names.length);
    u32(endView, 12, centralDirectory.length);
    u32(endView, 16, offset);
    u16(endView, 20, 0);
    return join([...localParts, centralDirectory, end]);
  }

  function manifest(project) {
    const name = String(project.name || "KeyCanvas Skin").replace(/[\r\n=]/g, " ").trim();
    const description = "Created with KeyCanvas";
    return encoder.encode(`Name=${name}\r\nDescription=${description}\r\nAuthor=KeyCanvas\r\nSupportPlatform=I\r\nMinImeCode=0\r\n`);
  }

  function fromDataUrl(dataUrl) {
    const encoded = String(dataUrl).split(",")[1];
    if (!encoded) throw new Error("音效文件格式无效");
    const binary = atob(encoded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  function putAscii(bytes, offset, text) {
    for (let index = 0; index < text.length; index++) bytes[offset + index] = text.charCodeAt(index);
  }

  function putU16(bytes, offset, value) {
    new DataView(bytes.buffer).setUint16(offset, value, false);
  }

  function putU32(bytes, offset, value) {
    new DataView(bytes.buffer).setUint32(offset, value, false);
  }

  function extended80(value) {
    const exponent = Math.floor(Math.log2(value));
    const biasedExponent = exponent + 16383;
    const significand = BigInt(Math.floor((value / 2 ** exponent) * 2 ** 63));
    const bytes = new Uint8Array(10);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, biasedExponent, false);
    for (let index = 9; index >= 2; index--) {
      bytes[index] = Number(significand >> BigInt((9 - index) * 8) & 0xffn);
    }
    return bytes;
  }

  function encodeAiff(channels, sampleRate) {
    const channelCount = Math.min(2, channels.length);
    const frameCount = channels[0].length;
    const pcmLength = frameCount * channelCount * 2;
    const padding = pcmLength % 2;
    const output = new Uint8Array(54 + pcmLength + padding);
    putAscii(output, 0, "FORM");
    putU32(output, 4, output.length - 8);
    putAscii(output, 8, "AIFF");
    putAscii(output, 12, "COMM");
    putU32(output, 16, 18);
    putU16(output, 20, channelCount);
    putU32(output, 22, frameCount);
    putU16(output, 26, 16);
    output.set(extended80(sampleRate), 28);
    putAscii(output, 38, "SSND");
    putU32(output, 42, 8 + pcmLength);
    putU32(output, 46, 0);
    putU32(output, 50, 0);
    let offset = 54;
    for (let frame = 0; frame < frameCount; frame++) {
      for (let channel = 0; channel < channelCount; channel++) {
        const sample = Math.max(-1, Math.min(1, channels[channel][frame]));
        new DataView(output.buffer).setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, false);
        offset += 2;
      }
    }
    return output;
  }

  function presetAiff(preset) {
    const rate = 44100;
    const duration = preset === "bubble" ? 0.13 : preset === "wood" ? 0.1 : 0.08;
    const frequency = preset === "bubble" ? 520 : preset === "wood" ? 930 : 660;
    const sampleCount = Math.floor(rate * duration);
    const samples = new Float32Array(sampleCount);
    for (let index = 0; index < sampleCount; index++) {
      const time = index / rate;
      const envelope = Math.exp(-time * (preset === "bubble" ? 22 : 34));
      const harmonic = preset === "wood" ? Math.sin(2 * Math.PI * frequency * 2.4 * time) * 0.18 : 0;
      samples[index] = envelope * (Math.sin(2 * Math.PI * frequency * time) * 0.55 + harmonic);
    }
    return encodeAiff([samples], rate);
  }

  async function uploadedAiff(asset) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("当前浏览器无法转换上传音效，请使用支持 Web Audio 的浏览器");
    const bytes = fromDataUrl(asset.data);
    const context = new AudioContextClass();
    try {
      const audio = await context.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      if (audio.duration > 5) throw new Error("按键音效最长支持 5 秒，请先裁剪音频");
      const channels = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, index) => audio.getChannelData(index));
      return encodeAiff(channels, audio.sampleRate);
    } catch (error) {
      if (error instanceof Error && error.message.includes("5 秒")) throw error;
      throw new Error("音效解码失败，请上传 WAV、MP3、OGG 或 AIFF 文件");
    } finally {
      await context.close();
    }
  }

  async function create(project, rows) {
    if (!project || !rows?.["26"] || !rows?.["9"]) throw new Error("无法生成皮肤包：键盘布局数据不完整");
    const records26 = layoutKeys(rows["26"], "26");
    const records9 = layoutKeys(rows["9"], "9");
    const allRecords = [...records26, ...records9];
    const keys = await renderAtlas(allRecords, project, "keys");
    const glyphs = await renderAtlas(allRecords, project, "glyphs");
    const panel = await renderPanel(project);
    const files = {
      "skin/Info.txt": manifest(project),
      "skin/demo.png": await window.renderPreviewCanvas().then(canvasBytes),
      "skin/port/gen.ini": encoder.encode("[PANEL]\r\nSIZE=640,432\r\nNO_BLUR=0\r\nKEY_NUM=0\r\nTIP_NUM=0\r\nBAR_H=0\r\nOFFSET_NUM=0\r\n"),
      "skin/port/cand.cnd": encoder.encode("[CAND]\r\nBACK_STYLE=147\r\nFORE_STYLE=176\r\nCELL_STYLE=176\r\nPADDING=0,0,0,0\r\nICON_NUM=0\r\n"),
      "skin/port/en_26.ini": encoder.encode(iniLayout(layoutSpecs[0], records26)),
      "skin/port/py_9.ini": encoder.encode(iniLayout(layoutSpecs[1], records9)),
      "skin/port/res/panel.png": panel,
      "skin/port/res/panel.til": encoder.encode("[GLOBAL]\r\nUSE_ALPHA=2\r\nTILE_NUM=1\r\n\r\n[IMG1]\r\nSOURCE_RECT=0,0,640,432\r\n"),
      "skin/port/res/keys.png": keys.png,
      "skin/port/res/keys.til": encoder.encode(keys.til),
      "skin/port/res/glyphs.png": glyphs.png,
      "skin/port/res/glyphs.til": encoder.encode(glyphs.til),
    };
    files["skin/port/res/default.css"] = encoder.encode(styleSheet(records26, records9));
    if (project.sound !== "off") {
      const [kind, soundId] = String(project.sound).split(":", 2);
      let soundBytes;
      if (kind === "custom") {
        const asset = project.assets.find((item) => item.id === soundId && item.type === "audio");
        if (!asset) throw new Error("所选音效素材不存在，请重新选择或上传");
        soundBytes = await uploadedAiff(asset);
      } else {
        soundBytes = presetAiff(project.sound);
      }
      files["skin/res/default.css"] = encoder.encode("PRESS_SOUND_PATH=keycanvas.aiff\r\n");
      files["skin/res/keycanvas.aiff"] = soundBytes;
    }
    return zipStore(files);
  }

  window.KeyCanvasBdi = { create };
})();
