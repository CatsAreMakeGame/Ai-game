(() => {
  'use strict';
  const hiddenAttribute = 'data-menu-page-hidden';
  const groups = [
    '.cards', '.ship-picker', '.recipe-list', '.shop-crates', '.premium-trails', '.update-gifts', '.gift-steps',
    '.supernova-shop', '.flagship', '.flagship-details', '.shop-access-card', '.overdrive-feature', '.overdrive-info',
    '.inventory-shell', '.inventory-scroll', '.inventory-tiles:not(.ingredient-bank)', '.starred-ships',
    '.mode-carousel', '.mode-reward-panels', '.mode-reward-section', '.mode-reward-rows',
    '.alien-pass-list', '.snowman-scene', '.snowman-reward-preview', '.snowman-milestones',
    '.index-layout', '.index-catalogue', '.index-group', '.index-list', '.index-details', '.index-notes', '.index-notes ul',
    '.reserve-grid', '.admin-category', '.admin-group:not(form)', '.admin-actions', '.keybind-section', '.settings-grid',
    '.account-card', '.loadout-presets',
    '.reel-other', '.reel-rewards'
  ].join(',');
  const tiledGroups = '.inventory-tiles:not(.ingredient-bank), .index-list';
  const pinnedPanel = '.inventory-tabs, .boost-assign, .ship-inventory-pages, [data-menu-pin]';
  const memory = new Map();
  const dialogs = new Set();
  const containerStates = new WeakMap();
  const panel = document.getElementById('panel');
  const panelBody = document.getElementById('panel-body');
  const overlay = document.getElementById('overlay');
  let panelKey;
  let pendingResize;

  function cssPixels(style, name) {
    return parseFloat(style[name]) || 0;
  }

  function outerHeight(element) {
    if (!element.getClientRects().length) return 0;
    const style = getComputedStyle(element);
    return element.offsetHeight + cssPixels(style, 'marginTop') + cssPixels(style, 'marginBottom');
  }

  function verticalInsets(element, includeBorder = false) {
    const style = getComputedStyle(element);
    const padding = cssPixels(style, 'paddingTop') + cssPixels(style, 'paddingBottom');
    return includeBorder ? padding + cssPixels(style, 'borderTopWidth') + cssPixels(style, 'borderBottomWidth') : padding;
  }

  function visibleChildren(element) {
    return [...element.children].filter(child => !child.hidden && getComputedStyle(child).display !== 'none');
  }

  function makeNavigation(label, changePage) {
    const nav = document.createElement('nav');
    nav.className = 'menu-pagination';
    nav.setAttribute('aria-label', label);
    const makeButton = (text, direction) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'menu-page-button';
      button.textContent = text;
      button.addEventListener('click', () => changePage(direction));
      return button;
    };
    const previous = makeButton('Previous', -1);
    const next = makeButton('Next', 1);
    const number = document.createElement('span');
    number.setAttribute('aria-live', 'polite');
    nav.append(previous, number, next);
    function update(index, count) {
      nav.hidden = count <= 1;
      number.textContent = 'Page ' + (index + 1) + ' of ' + count;
      const focus = document.activeElement;
      previous.disabled = index === 0;
      next.disabled = index === count - 1;
      if (focus === previous && previous.disabled) next.focus({ preventScroll: true });
      else if (focus === next && next.disabled) previous.focus({ preventScroll: true });
    }
    return { nav, update };
  }

  function gatherUnits(content, pinned) {
    const units = [];
    const tracked = new Set();
    function gather(node, ancestors) {
      tracked.add(node);
      const path = [...ancestors, node];
      if (node.matches(tiledGroups)) {
        const tiles = visibleChildren(node);
        const columns = getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length;
        for (let i = 0; i < tiles.length; i += columns) {
          const row = tiles.slice(i, i + columns);
          row.forEach(tile => tracked.add(tile));
          units.push([...path, ...row]);
        }
        if (tiles.length) return;
      }
      if (node.matches(groups)) {
        const children = visibleChildren(node);
        const headings = children.filter(child => child.matches('h2, h3, h4, .index-sort, .inventory-tabs, [data-menu-pin]'));
        const entries = children.filter(child => !headings.includes(child));
        if (entries.length) {
          headings.forEach(heading => tracked.add(heading));
          entries.forEach(child => gather(child, [...path, ...headings]));
          return;
        }
      }
      units.push(path);
    }
    visibleChildren(content).filter(node => !pinned.includes(node)).forEach(node => gather(node, []));
    return { units, tracked };
  }

  function setVisible(nodes, visible) {
    for (const node of nodes) node.toggleAttribute(hiddenAttribute, !visible);
  }

  function resetVisibility(content) {
    for (const node of content.querySelectorAll('[' + hiddenAttribute + ']')) {
      if (!node.closest('[data-menu-local-list]')) node.removeAttribute(hiddenAttribute);
    }
  }

  function paginate(content, container, available, key, pinnedSelector, focus) {
    const old = containerStates.get(container);
    old?.navigation.nav.remove();
    resetVisibility(content);
    content.style.removeProperty('zoom');
    content.classList.remove('menu-page-fallback');
    const navigation = makeNavigation('Menu pages', direction => select(page + direction));
    content.after(navigation.nav);
    const availableWithNav = Math.max(1, available - outerHeight(navigation.nav));
    const heightLimit = content.scrollHeight <= available ? available : availableWithNav;
    const proposed = visibleChildren(content).filter(node => node.matches(pinnedSelector));
    const pinned = [];
    let pinnedHeight = 0;
    for (const node of proposed) {
      const height = outerHeight(node);
      if (node.matches('.inventory-tabs') || pinnedHeight + height <= heightLimit * .65) {
        pinned.push(node);
        pinnedHeight += height;
      }
    }
    const { units, tracked } = gatherUnits(content, pinned);
    const pages = [];
    let selected = new Set();
    let count = 0;
    if (content.scrollHeight <= available) pages.push(new Set(tracked));
    else {
      setVisible(tracked, false);
      for (const path of units) {
        const added = path.filter(node => !selected.has(node));
        setVisible(added, true);
        if (count && content.scrollHeight > availableWithNav) {
          pages.push(selected);
          setVisible(selected, false);
          selected = new Set(path);
          setVisible(path, true);
          count = 1;
        } else {
          added.forEach(node => selected.add(node));
          count++;
        }
      }
      if (selected.size || !pages.length) pages.push(selected);
    }

    function pageFor(element) {
      if (!element) return -1;
      if (pinned.some(node => node.contains(element))) return -1;
      let owner = element;
      while (owner && owner !== content && !tracked.has(owner)) owner = owner.parentElement;
      return pages.findIndex(nodes => nodes.has(owner));
    }

    let page = 0;
    function select(index) {
      page = Math.min(Math.max(0, index), pages.length - 1);
      memory.set(key, page);
      for (const node of tracked) node.toggleAttribute(hiddenAttribute, !pages[page].has(node));
      navigation.update(page, pages.length);
      content.style.removeProperty('zoom');
      content.classList.remove('menu-page-fallback');
      const limit = pages.length > 1 ? availableWithNav : available;
      const natural = content.scrollHeight;
      if (natural > limit + 1) {
        const scale = Math.max(.66, (limit - 3) / natural);
        content.style.zoom = String(scale);
        content.classList.toggle('menu-page-fallback', content.scrollHeight * scale > limit + 1);
      }
      content.scrollTop = content.scrollLeft = 0;
    }
    const state = { navigation, show(element) {
      const target = pageFor(element);
      if (target >= 0) select(target);
    } };
    containerStates.set(container, state);
    const focusedPage = pageFor(focus);
    select(focusedPage >= 0 ? focusedPage : memory.get(key) ?? 0);
  }

  function localLists(content, key, focus) {
    for (const list of content.querySelectorAll('.ingredient-bank, .outfit-parts')) {
      const oldNavigation = list.nextElementSibling;
      if (oldNavigation?.matches('.menu-local-navigation')) oldNavigation.remove();
      const items = [...list.children].filter(node => node.matches('button') && !node.hidden);
      list.dataset.menuLocalList = '';
      setVisible(items, true);
      const columns = list.matches('.ingredient-bank')
        ? getComputedStyle(list).gridTemplateColumns.split(' ').length
        : 1;
      const limit = columns * (innerHeight <= 670 ? 1 : 2);
      const total = Math.max(1, Math.ceil(items.length / limit));
      const listKey = key + ':' + list.classList[0];
      let page = 0;
      const navigation = makeNavigation(list.matches('.ingredient-bank') ? 'Ingredient pages' : 'Upgrade pages', step => select(page + step));
      navigation.nav.classList.add('menu-local-navigation');
      list.after(navigation.nav);
      function select(index) {
        page = Math.min(Math.max(0, index), total - 1);
        memory.set(listKey, page);
        items.forEach((item, i) => item.toggleAttribute(hiddenAttribute, Math.floor(i / limit) !== page));
        navigation.update(page, total);
      }
      const focused = items.indexOf(focus);
      select(focused >= 0 ? Math.floor(focused / limit) : memory.get(listKey) ?? 0);
    }
  }

  function fitPanel(key = panelKey, focus, resetPage = false) {
    if (!key || panel.hidden || !overlay.clientHeight) return;
    const tab = panelBody.querySelector('.inventory-tabs [aria-pressed="true"]')?.textContent.trim() ?? '';
    const id = 'panel:' + key + ':' + tab;
    if (resetPage) memory.delete(id);
    panelKey = key;
    resetVisibility(panelBody);
    panelBody.style.removeProperty('zoom');
    localLists(panelBody, id, focus);
    const chrome = outerHeight(panel.querySelector('.panel-head')) + outerHeight(document.getElementById('panel-note'));
    const budget = Math.max(1, Math.floor(overlay.clientHeight - verticalInsets(overlay) - verticalInsets(panel, true) - chrome - 3));
    paginate(panelBody, panel, budget, id, pinnedPanel, focus);
  }

  function fitDialog(dialog, focus) {
    if (!dialog.open) return;
    if (!dialogs.has(dialog)) {
      dialogs.add(dialog);
      dialog.addEventListener('close', () => dialogs.delete(dialog), { once: true });
    }
    let content = dialog.querySelector(':scope > .menu-dialog-content');
    if (!content) {
      content = document.createElement('div');
      content.className = 'menu-dialog-content';
      dialog.prepend(content);
    }
    const existingNav = containerStates.get(dialog)?.navigation.nav;
    for (const node of [...dialog.children]) {
      if (node !== content && node !== existingNav) content.append(node);
    }
    dialog.classList.add('menu-paged-dialog');
    const sizing = getComputedStyle(dialog);
    const max = cssPixels(sizing, 'maxHeight') || Math.min(740, innerHeight - 20);
    const budget = Math.max(1, Math.floor(max - verticalInsets(dialog, true)));
    const key = 'dialog:' + (dialog.id || dialog.getAttribute('aria-label') || content.querySelector('h2')?.textContent || '');
    paginate(content, dialog, budget, key, 'h2, .quest-actions, [data-menu-pin]', focus);
  }

  function refit() {
    cancelAnimationFrame(pendingResize);
    pendingResize = requestAnimationFrame(() => {
      fitPanel(panelKey, document.activeElement);
      for (const dialog of dialogs) {
        if (dialog.open && dialog.isConnected) fitDialog(dialog, document.activeElement);
        else dialogs.delete(dialog);
      }
    });
  }
  window.addEventListener('resize', refit);
  if (typeof ResizeObserver === 'function') new ResizeObserver(refit).observe(overlay);

  window.AG.menuPages = { fitPanel, fitDialog, show(container, element) {
    containerStates.get(container)?.show(element);
  } };
})();
