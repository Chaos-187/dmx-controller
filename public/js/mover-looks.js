/* Config → Motion. Changes stay in the draft until Save; editing never sends DMX. */
const MoverLooks = (() => {
  const $ = id => document.getElementById(id);
  const form = $('moverLookForm');
  const source = $('lookSource');
  const saved = $('savedLooks');
  const list = $('lookFixtures');
  const settings = $('lookSettings');
  const axes = [['focus', 'Focus'], ['gobo_rotation', 'Rotation'], ['prism', 'Prism']];
  const palette = ['#ffffff', '#ff0000', '#ff8000', '#ffe000', '#00ff00', '#00ffff', '#0000ff', '#9030ff', '#ff00ae'];
  let presets = [];
  let fixtures = [];
  let movers = [];
  let active;
  let editing;
  let dirty = false;
  let busy = false;

  document.querySelectorAll('.motion-switch button').forEach(button => {
    button.onclick = () => {
      for (const item of button.parentElement.children) {
        item.setAttribute('aria-pressed', String(item === button));
        $(item.getAttribute('aria-controls')).hidden = item !== button;
      }
    };
  });

  function message(text = '', error = false) {
    $('lookStatus').classList.toggle('error', error);
    $('lookStatus').textContent = text;
  }

  function makeMover(fix, aim, pos) {
    const types = new Set(fix.channels.map(ch => ch.type));
    const slots = types.has('gobo') ? fix.gobo_wheel_map || [] : [];
    const rgb = ['red', 'green', 'blue', 'white'].some(k => types.has(k));
    const wheel = types.has('color_wheel') ? fix.color_wheel_map || [] : [];
    const values = pos ? { ...pos } : { fixture_id: fix.id };
    if (values.slot_label && slots[values.slot_index]?.label !== values.slot_label) {
      values.slot_index = slots.findIndex(s => s.label === values.slot_label);
    }
    if (slots[values.slot_index]) values.slot_label = slots[values.slot_index].label || '';
    return { fix, aim, values, slots, types, rgb, wheel, included: !!pos };
  }

  function colorOf(m) {
    return m.values.color_hex || m.slots[m.values.slot_index]?.color_hex;
  }

  function sync() {
    const count = movers.filter(m => m.included).length;
    $('lookCount').textContent = `${count}/${movers.length}`;
    $('saveLook').disabled = busy || !count;
    $('copyLook').disabled = !active?.included || count < 2;
    $('copyLook').textContent = count > 1 && active?.included ? `Copy to ${count - 1} other${count > 2 ? 's' : ''}` : 'Copy to selected';
    $('resetLook').disabled = !active?.included;
    for (const m of movers) {
      m.row.classList.toggle('current', active === m);
      m.row.querySelector('input').checked = m.included;
      m.row.querySelector('button').setAttribute('aria-pressed', String(active === m));
      m.row.querySelector('i').style.backgroundColor = m.included ? colorOf(m) || '' : '';
    }
  }

  function changed() {
    dirty = true;
    message();
    sync();
  }

  function setValue(key, value) {
    active.included = true;
    if (value == null) delete active.values[key];
    else active.values[key] = value;
    changed();
  }

  function filter() {
    const text = $('lookFilter').value.trim().toLowerCase();
    for (const m of movers) m.row.hidden = !m.fix.name.toLowerCase().includes(text);
    $('lookEmpty').hidden = movers.some(m => !m.row.hidden);
    $('lookEmpty').textContent = movers.length ? 'No matching movers' : 'No movers at this position';
    $('lookAll').disabled = $('lookNone').disabled = !$('lookEmpty').hidden;
  }

  function renderList() {
    list.replaceChildren();
    for (const m of movers) {
      const row = m.row = document.createElement('div');
      row.className = 'look-row';
      row.innerHTML = `<input type="checkbox"><button type="button"><span>${esc(m.fix.name)}</span><i></i></button>`;
      const include = row.querySelector('input');
      include.setAttribute('aria-label', `Include ${m.fix.name}`);
      include.onchange = () => {
        m.included = include.checked;
        if (m.included && !active?.included) active = m;
        if (!m.included && active === m) active = movers.find(other => other.included) || m;
        changed();
        inspect();
      };
      const button = row.querySelector('button');
      button.title = `Include and edit ${m.fix.name}`;
      button.onclick = () => {
        active = m;
        if (!m.included) { m.included = true; changed(); }
        inspect();
      };
      list.append(row);
    }
    const empty = document.createElement('p');
    empty.id = 'lookEmpty';
    list.append(empty);
    $('lookFilter').value = '';
    filter();
    inspect();
    if (active) list.scrollTop = Math.max(0, active.row.offsetTop - list.clientHeight / 2);
  }

  function option(container, text, selected, choose) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.setAttribute('aria-pressed', String(selected));
    button.onclick = () => {
      const index = [...container.children].indexOf(button);
      const scroll = container.scrollTop;
      choose();
      inspect();
      const updated = $(container.id);
      updated.scrollTop = scroll;
      updated.children[index]?.focus({ preventScroll: true });
    };
    container.append(button);
    return button;
  }

  function choices(title, id) {
    const heading = document.createElement('h5');
    heading.textContent = title;
    const group = document.createElement('div');
    group.id = id;
    group.className = 'look-options';
    settings.append(heading, group);
    return group;
  }

  function renderColor(m) {
    const colors = choices('Color', 'lookColors');
    option(colors, 'Auto', !m.values.color_hex, () => setValue('color_hex', null));
    const swatches = m.rgb ? palette.map(color_hex => ({ color_hex })) : m.wheel;
    for (const { color_hex, label } of swatches) {
      if (!/^#[\da-f]{6}$/i.test(color_hex)) continue;
      const selected = m.values.color_hex?.toLowerCase() === color_hex.toLowerCase();
      const button = option(colors, '', selected, () => setValue('color_hex', color_hex));
      button.className = 'look-swatch';
      button.style.backgroundColor = color_hex;
      button.title = label || color_hex;
      button.setAttribute('aria-label', button.title);
    }
    if (m.rgb) {
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.title = 'Custom color';
      picker.setAttribute('aria-label', picker.title);
      picker.value = colorOf(m) || '#ffffff';
      picker.oninput = () => {
        setValue('color_hex', picker.value);
        colors.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'));
      };
      colors.append(picker);
    }
  }

  function renderGobos(m) {
    const group = choices('Gobo', 'lookGobos');
    option(group, 'Unchanged', m.values.slot_index == null, () => {
      delete m.values.slot_label;
      setValue('slot_index', null);
    });
    m.slots.forEach((slot, i) => {
      const label = slot.label || `Slot ${i + 1}`;
      const button = option(group, label, i === m.values.slot_index, () => {
        m.values.slot_label = slot.label || '';
        setValue('slot_index', i);
      });
      if (slot.image_url) {
        const img = new Image();
        img.alt = '';
        img.src = slot.image_url;
        img.onerror = () => img.remove();
        button.prepend(img);
      }
    });
    if (m.values.slot_index != null && !m.slots[m.values.slot_index]) {
      message(`${m.fix.name}: saved gobo missing. Choose a replacement or Unchanged.`, true);
    }
  }

  function renderSlider(m, key, title) {
    const slot = m.slots[m.values.slot_index];
    const fallback = slot?.[key] ?? (slot && key === 'prism' ? 0 : null);
    const row = document.createElement('div');
    row.className = 'look-slider';
    row.innerHTML = `<label for="look-${key}">${title}</label>
      <input type="range" min="0" max="255" id="look-${key}">
      <input type="number" min="0" max="255" aria-label="${title} value">
      <button type="button" class="look-link" title="Use default ${title.toLowerCase()}">Auto</button>`;
    const [slider, number] = row.querySelectorAll('input');
    const auto = row.querySelector('button');
    number.placeholder = fallback ?? '—';
    number.value = m.values[key] ?? '';
    slider.value = m.values[key] ?? fallback ?? 0;
    auto.setAttribute('aria-pressed', String(m.values[key] == null));
    function update(value) {
      setValue(key, value);
      slider.value = value ?? fallback ?? 0;
      number.value = value ?? '';
      auto.setAttribute('aria-pressed', String(value == null));
    }
    slider.oninput = () => update(+slider.value);
    number.oninput = () => update(number.value === '' ? null : Math.min(255, Math.max(0, Math.round(+number.value))));
    auto.onclick = () => update(null);
    settings.append(row);
  }

  function inspect() {
    sync();
    settings.replaceChildren();
    $('lookFixtureName').textContent = active?.fix.name || 'No movers';
    $('lookAim').textContent = active ? `Pan ${active.aim.pan} · Tilt ${active.aim.tilt}` : '';
    if (!active) {
      settings.textContent = 'Choose a position with enabled movers, or save one under Positions.';
      return;
    }
    if (active.rgb || active.wheel.length) renderColor(active);
    if (active.slots.length || active.values.slot_index != null) renderGobos(active);
    for (const [key, label] of axes) {
      if (active.types.has(key)) renderSlider(active, key, label);
    }
    if (!settings.children.length) settings.textContent = 'Position only. No beam controls mapped for this mover.';
  }

  function selectSource(positions) {
    const base = presets.find(p => p.id === +source.value);
    movers = [];
    for (const aim of base?.positions || []) {
      const fix = fixtures.find(f => f.id === aim.fixture_id);
      if (fix) movers.push(makeMover(fix, aim, positions.find(p => p.fixture_id === fix.id)));
    }
    active = movers.find(m => m.included) || movers[0];
    renderList();
  }

  function edit(look) {
    editing = look?.id ?? null;
    saved.value = editing ?? '';
    $('lookName').value = look?.name || '';
    if (look) source.value = String(look.source_preset_id);
    $('saveLook').textContent = look ? 'Update look' : 'Save look';
    $('deleteLook').hidden = !look;
    dirty = false;
    message();
    selectSource(look?.positions || []);
  }

  function load(all, available) {
    presets = all;
    fixtures = available;
    const previous = source.value;
    source.replaceChildren();
    saved.replaceChildren(new Option('+ New look', ''));
    for (const p of presets) {
      const select = p.source_preset_id == null ? source : saved;
      select.add(new Option(p.name, String(p.id)));
    }
    if ([...source.options].some(o => o.value === previous)) source.value = previous;
    edit(presets.find(p => p.id === editing));
  }

  async function save(remove) {
    if (busy) return;
    const positions = movers.filter(m => m.included).map(m => m.values);
    if (!remove && !positions.length) return message('Select at least one mover.', true);
    const missing = movers.find(m => m.included && m.values.slot_index != null && !m.slots[m.values.slot_index]);
    if (!remove && missing) { active = missing; inspect(); return; }
    const body = { name: $('lookName').value.trim(), source_preset_id: +source.value, positions };
    busy = true;
    form.inert = true;
    message('Saving…');
    try {
      const res = await authFetch('/api/mover-presets' + (editing ? '/' + editing : ''), {
        method: remove ? 'DELETE' : editing ? 'PUT' : 'POST',
        body: remove ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);
      editing = remove ? null : data.id;
      await loadMoverConfig();
      message(remove ? 'Look deleted.' : 'Look saved.');
    } catch (err) {
      message(err.message, true);
    } finally {
      busy = false;
      form.inert = false;
      sync();
    }
  }

  $('copyLook').onclick = () => {
    const from = active.values;
    let copied = 0;
    for (const m of movers) {
      if (m === active || !m.included) continue;
      const to = m.values;
      if ((active.rgb || active.wheel.length) && (m.rgb || m.wheel.length)) to.color_hex = from.color_hex;
      for (const [key] of axes) {
        if (m.types.has(key) && active.types.has(key)) to[key] = from[key];
      }
      if (active.slots.length && m.slots.length) {
        const sameWheel = active.fix.resolved_gobo_set_id != null
          ? active.fix.resolved_gobo_set_id === m.fix.resolved_gobo_set_id
          : active.fix.fixture_type_id === m.fix.fixture_type_id && !m.fix.resolved_gobo_set_id;
        const index = sameWheel ? from.slot_index : m.slots.findIndex(s => from.slot_label && s.label === from.slot_label);
        if (from.slot_index == null) {
          delete to.slot_index;
          delete to.slot_label;
        } else if (m.slots[index]) {
          to.slot_index = index;
          to.slot_label = m.slots[index].label || '';
        }
      }
      copied++;
    }
    changed();
    message(`Copied compatible settings to ${copied} mover${copied === 1 ? '' : 's'}.`);
  };
  $('resetLook').onclick = () => {
    active.values = { fixture_id: active.fix.id };
    changed();
    inspect();
  };
  $('lookFilter').oninput = filter;
  $('lookFilter').onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  for (const all of [true, false]) {
    $(all ? 'lookAll' : 'lookNone').onclick = () => {
      for (const m of movers) if (!m.row.hidden) m.included = all;
      if (!active?.included) active = movers.find(m => m.included) || active;
      changed();
      inspect();
    };
  }
  $('lookName').oninput = changed;
  saved.onchange = () => {
    if (dirty && !confirm('Discard unsaved look settings?')) { saved.value = editing ?? ''; return; }
    edit(presets.find(p => p.id === +saved.value));
  };
  source.onchange = () => {
    changed();
    selectSource(movers.filter(m => m.included).map(m => m.values));
  };
  form.onsubmit = e => { e.preventDefault(); return save(false); };
  $('deleteLook').onclick = () => {
    if (editing && confirm('Delete this mover look?')) save(true);
  };
  return { load };
})();
