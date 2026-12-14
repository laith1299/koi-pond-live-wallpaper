(function () {
  'use strict';

  var currentState = {
    settings: {
      wallpaperActive: true,
      isPaused: false,
      mouseInteractionEnabled: true,
      selectedBackground: 'obsidian_emerald_depths.jpg',
      fishCount: 18,
      swimSpeed: 1.0,
      interactionRadius: 190,
      interactionSensitivity: 1.0,
      rippleIntensity: 1.0,
      qualityMode: 'Balanced',
      startWithWindows: false,
      minimizeToTray: true,
      autoPauseOnFullscreen: true
    },
    backgrounds: [],
    status: {
      active: true,
      paused: false,
      autoPaused: false,
      fps: 0
    },
    previewId: null
  };

  var el = {
    statusBadge: document.getElementById('statusBadge'),
    statusText: document.getElementById('statusText'),
    savedIndicator: document.getElementById('savedIndicator'),
    btnStart: document.getElementById('btnStart'),
    btnPause: document.getElementById('btnPause'),
    btnResume: document.getElementById('btnResume'),
    btnStop: document.getElementById('btnStop'),
    chkMouseTop: document.getElementById('chkMouseTop'),
    chkMouseMain: document.getElementById('chkMouseMain'),
    previewImage: document.getElementById('previewImage'),
    previewBadge: document.getElementById('previewBadge'),
    previewActiveTag: document.getElementById('previewActiveTag'),
    previewTitle: document.getElementById('previewTitle'),
    previewDesc: document.getElementById('previewDesc'),
    btnApplyBg: document.getElementById('btnApplyBg'),
    btnImportBg: document.getElementById('btnImportBg'),
    btnOpenBgFolder: document.getElementById('btnOpenBgFolder'),
    btnRefreshBg: document.getElementById('btnRefreshBg'),
    bgCountLabel: document.getElementById('bgCountLabel'),
    bgGrid: document.getElementById('bgGrid'),
    rngFishCount: document.getElementById('rngFishCount'),
    valFishCount: document.getElementById('valFishCount'),
    rngSwimSpeed: document.getElementById('rngSwimSpeed'),
    valSwimSpeed: document.getElementById('valSwimSpeed'),
    rngRippleIntensity: document.getElementById('rngRippleIntensity'),
    valRippleIntensity: document.getElementById('valRippleIntensity'),
    rngRadius: document.getElementById('rngRadius'),
    valRadius: document.getElementById('valRadius'),
    rngSensitivity: document.getElementById('rngSensitivity'),
    valSensitivity: document.getElementById('valSensitivity'),
    chkStartup: document.getElementById('chkStartup'),
    chkTray: document.getElementById('chkTray'),
    chkAutoPause: document.getElementById('chkAutoPause'),
    btnResetDefaults: document.getElementById('btnResetDefaults'),
    btnQuitApp: document.getElementById('btnQuitApp'),
    toast: document.getElementById('toast')
  };

  var savedTimer = 0;
  var toastTimer = 0;
  var settingsUpdateTimer = 0;

  function sendToHost(payload) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(payload);
    }
  }

  function showSaved() {
    el.savedIndicator.classList.add('show');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(function () {
      el.savedIndicator.classList.remove('show');
    }, 1400);
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('show');
    }, 2400);
  }

  function renderStatus() {
    var st = currentState.status;
    el.statusBadge.classList.remove('running', 'paused', 'stopped');

    if (!st.active) {
      el.statusBadge.classList.add('stopped');
      el.statusText.textContent = 'Stopped';
      el.btnStart.disabled = false;
      el.btnPause.disabled = true;
      el.btnResume.disabled = true;
      el.btnStop.disabled = true;
    } else if (st.paused || st.autoPaused) {
      el.statusBadge.classList.add('paused');
      el.statusText.textContent = st.autoPaused && !st.paused ? 'Auto-Paused (Fullscreen)' : 'Paused';
      el.btnStart.disabled = true;
      el.btnPause.disabled = true;
      el.btnResume.disabled = false;
      el.btnStop.disabled = false;
    } else {
      el.statusBadge.classList.add('running');
      el.statusText.textContent = 'Running • ' + (st.fps > 0 ? st.fps : 60) + ' FPS';
      el.btnStart.disabled = true;
      el.btnPause.disabled = false;
      el.btnResume.disabled = true;
      el.btnStop.disabled = false;
    }
  }

  function findBackground(id) {
    for (var i = 0; i < currentState.backgrounds.length; i++) {
      if (currentState.backgrounds[i].id === id) return currentState.backgrounds[i];
    }
    return currentState.backgrounds[0] || null;
  }

  function renderPreview() {
    var bg = findBackground(currentState.previewId || currentState.settings.selectedBackground);
    if (!bg) return;

    currentState.previewId = bg.id;
    var isApplied = (bg.id === currentState.settings.selectedBackground);

    el.previewImage.src = bg.url;
    el.previewTitle.textContent = bg.name;
    el.previewDesc.textContent = bg.description || 'Top-down Japanese pond floor environment.';
    el.previewBadge.textContent = bg.isCustom ? 'Custom' : 'Built-in';
    el.previewActiveTag.style.display = isApplied ? 'inline-block' : 'none';
    el.btnApplyBg.disabled = isApplied;
    el.btnApplyBg.textContent = isApplied ? 'Currently Active' : 'Apply Background';
  }

  function renderBackgroundGrid() {
    var list = currentState.backgrounds || [];
    el.bgCountLabel.textContent = list.length + (list.length === 1 ? ' background' : ' backgrounds');
    el.bgGrid.innerHTML = '';

    list.forEach(function (bg) {
      var isActive = (bg.id === currentState.settings.selectedBackground);
      var isPreview = (bg.id === currentState.previewId);

      var tile = document.createElement('div');
      tile.className = 'bg-tile' + (isActive ? ' active-bg' : '') + (isPreview ? ' previewing' : '');

      var img = document.createElement('img');
      img.className = 'bg-thumb';
      img.src = bg.url;
      img.alt = bg.name;
      tile.appendChild(img);

      if (bg.isCustom) {
        var delBtn = document.createElement('button');
        delBtn.className = 'bg-delete';
        delBtn.title = 'Remove custom background';
        delBtn.innerHTML = '&times;';
        delBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          sendToHost({ type: 'deleteBackground', id: bg.id });
        });
        tile.appendChild(delBtn);
      }

      var info = document.createElement('div');
      info.className = 'bg-info';
      var nameSpan = document.createElement('span');
      nameSpan.className = 'bg-name';
      nameSpan.textContent = bg.name;

      var tagSpan = document.createElement('span');
      tagSpan.className = 'bg-tag' + (isActive ? ' active' : '');
      tagSpan.textContent = isActive ? 'Active' : (bg.isCustom ? 'Custom' : 'Built-in');

      info.appendChild(nameSpan);
      info.appendChild(tagSpan);
      tile.appendChild(info);

      tile.addEventListener('click', function () {
        currentState.previewId = bg.id;
        renderPreview();
        renderBackgroundGrid();
      });

      tile.addEventListener('dblclick', function () {
        currentState.previewId = bg.id;
        applySelectedPreview();
      });

      el.bgGrid.appendChild(tile);
    });

    renderPreview();
  }

  function renderSettingsControls() {
    var s = currentState.settings;
    el.chkMouseTop.checked = !!s.mouseInteractionEnabled;
    el.chkMouseMain.checked = !!s.mouseInteractionEnabled;

    el.rngFishCount.value = s.fishCount;
    el.valFishCount.textContent = String(s.fishCount);

    el.rngSwimSpeed.value = s.swimSpeed;
    el.valSwimSpeed.textContent = Number(s.swimSpeed).toFixed(2) + '×';

    el.rngRippleIntensity.value = s.rippleIntensity;
    el.valRippleIntensity.textContent = Number(s.rippleIntensity).toFixed(2) + '×';

    el.rngRadius.value = s.interactionRadius;
    el.valRadius.textContent = s.interactionRadius + ' px';

    el.rngSensitivity.value = s.interactionSensitivity;
    el.valSensitivity.textContent = Number(s.interactionSensitivity).toFixed(2) + '×';

    el.rngRadius.disabled = !s.mouseInteractionEnabled;
    el.rngSensitivity.disabled = !s.mouseInteractionEnabled;

    document.querySelectorAll('.quality-card').forEach(function (card) {
      card.classList.toggle('active', card.getAttribute('data-quality') === s.qualityMode);
    });

    el.chkStartup.checked = !!s.startWithWindows;
    el.chkTray.checked = !!s.minimizeToTray;
    el.chkAutoPause.checked = !!s.autoPauseOnFullscreen;
  }

  function pushSettingsUpdate(immediate) {
    clearTimeout(settingsUpdateTimer);
    var send = function () {
      sendToHost({
        type: 'updateSettings',
        settings: currentState.settings
      });
      showSaved();
    };
    if (immediate) {
      send();
    } else {
      settingsUpdateTimer = setTimeout(send, 45);
    }
  }

  function applySelectedPreview() {
    if (!currentState.previewId) return;
    currentState.settings.selectedBackground = currentState.previewId;
    renderBackgroundGrid();
    sendToHost({ type: 'selectBackground', id: currentState.previewId });
    showSaved();
    showToast('Pond background updated');
  }

  // Tab Navigation
  document.querySelectorAll('.tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      document.getElementById('tab-' + target).classList.add('active');
    });
  });

  // Playback Controls
  el.btnStart.addEventListener('click', function () { sendToHost({ type: 'command', action: 'start' }); });
  el.btnPause.addEventListener('click', function () { sendToHost({ type: 'command', action: 'pause' }); });
  el.btnResume.addEventListener('click', function () { sendToHost({ type: 'command', action: 'resume' }); });
  el.btnStop.addEventListener('click', function () { sendToHost({ type: 'command', action: 'stop' }); });

  function onMouseToggle(val) {
    currentState.settings.mouseInteractionEnabled = val;
    renderSettingsControls();
    pushSettingsUpdate(true);
  }
  el.chkMouseTop.addEventListener('change', function () { onMouseToggle(el.chkMouseTop.checked); });
  el.chkMouseMain.addEventListener('change', function () { onMouseToggle(el.chkMouseMain.checked); });

  // Background Buttons
  el.btnApplyBg.addEventListener('click', applySelectedPreview);
  el.btnImportBg.addEventListener('click', function () { sendToHost({ type: 'importBackground' }); });
  el.btnOpenBgFolder.addEventListener('click', function () { sendToHost({ type: 'openBackgroundsFolder' }); });
  el.btnRefreshBg.addEventListener('click', function () {
    sendToHost({ type: 'refreshBackgrounds' });
    showToast('Scanned backgrounds folder');
  });

  // Sliders
  el.rngFishCount.addEventListener('input', function () {
    currentState.settings.fishCount = parseInt(el.rngFishCount.value, 10);
    el.valFishCount.textContent = String(currentState.settings.fishCount);
    pushSettingsUpdate(false);
  });

  el.rngSwimSpeed.addEventListener('input', function () {
    currentState.settings.swimSpeed = parseFloat(el.rngSwimSpeed.value);
    el.valSwimSpeed.textContent = currentState.settings.swimSpeed.toFixed(2) + '×';
    pushSettingsUpdate(false);
  });

  el.rngRippleIntensity.addEventListener('input', function () {
    currentState.settings.rippleIntensity = parseFloat(el.rngRippleIntensity.value);
    el.valRippleIntensity.textContent = currentState.settings.rippleIntensity.toFixed(2) + '×';
    pushSettingsUpdate(false);
  });

  el.rngRadius.addEventListener('input', function () {
    currentState.settings.interactionRadius = parseInt(el.rngRadius.value, 10);
    el.valRadius.textContent = currentState.settings.interactionRadius + ' px';
    pushSettingsUpdate(false);
  });

  el.rngSensitivity.addEventListener('input', function () {
    currentState.settings.interactionSensitivity = parseFloat(el.rngSensitivity.value);
    el.valSensitivity.textContent = currentState.settings.interactionSensitivity.toFixed(2) + '×';
    pushSettingsUpdate(false);
  });

  // Quality cards
  document.querySelectorAll('.quality-card').forEach(function (card) {
    card.addEventListener('click', function () {
      currentState.settings.qualityMode = card.getAttribute('data-quality');
      renderSettingsControls();
      pushSettingsUpdate(true);
    });
  });

  // App toggles
  el.chkStartup.addEventListener('change', function () {
    currentState.settings.startWithWindows = el.chkStartup.checked;
    pushSettingsUpdate(true);
  });
  el.chkTray.addEventListener('change', function () {
    currentState.settings.minimizeToTray = el.chkTray.checked;
    pushSettingsUpdate(true);
  });
  el.chkAutoPause.addEventListener('change', function () {
    currentState.settings.autoPauseOnFullscreen = el.chkAutoPause.checked;
    pushSettingsUpdate(true);
  });

  el.btnResetDefaults.addEventListener('click', function () {
    sendToHost({ type: 'resetDefaults' });
    showToast('Default settings restored');
  });

  el.btnQuitApp.addEventListener('click', function () {
    sendToHost({ type: 'command', action: 'quit' });
  });

  // Messages from C# host
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener('message', function (ev) {
      var msg = ev.data;
      if (typeof msg === 'string') {
        try { msg = JSON.parse(msg); } catch (ex) { return; }
      }
      if (!msg || !msg.type) return;

      if (msg.type === 'state') {
        if (msg.settings) currentState.settings = msg.settings;
        if (msg.backgrounds) currentState.backgrounds = msg.backgrounds;
        if (msg.status) currentState.status = msg.status;
        if (!currentState.previewId || msg.forcePreviewToSelected) {
          currentState.previewId = currentState.settings.selectedBackground;
        }
        renderStatus();
        renderSettingsControls();
        renderBackgroundGrid();
      } else if (msg.type === 'status') {
        currentState.status = msg.status;
        renderStatus();
      } else if (msg.type === 'toast') {
        showToast(msg.message || '');
      }
    });
  }

  sendToHost({ type: 'controlReady' });
})();
