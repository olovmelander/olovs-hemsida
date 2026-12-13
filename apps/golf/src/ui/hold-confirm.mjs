/* Two-stage destructive confirmation:
   1) Tap once to arm ("Säker? Håll inne", auto-disarms after armMs).
   2) Press and hold for holdMs (~1.2 s) to confirm while --hold-p sweeps 0 -> 1.
   Releasing early cancels cleanly without firing onConfirm. Supports touch,
   mouse, and keyboard (Space / Enter). */

export function bindHoldConfirm(
  button,
  {
    idleLabel = 'Ta bort rundan',
    armedLabel = 'Säker? Håll inne',
    holdingLabel = 'Håll inne…',
    armMs = 5000,
    holdMs = 1200,
    onConfirm,
  } = {},
) {
  let armed = false;
  let holding = false;
  let ignoreNextClick = false;
  let armTimer = 0;
  let holdRaf = 0;
  let holdTimer = 0;
  let holdStart = 0;
  let activePointerId = null;
  let activeKey = null;

  const setProgress = p => {
    button.style.setProperty('--hold-p', String(Math.max(0, Math.min(1, p))));
  };

  const clearHold = () => {
    if (holdRaf) cancelAnimationFrame(holdRaf);
    clearTimeout(holdTimer);
    holdRaf = 0;
    holdTimer = 0;
    holding = false;
    activeKey = null;
    if (activePointerId != null) {
      try { button.releasePointerCapture?.(activePointerId); } catch { /* ignore */ }
      activePointerId = null;
    }
    button.classList.remove('is-holding');
    setProgress(0);
  };

  const disarm = () => {
    clearHold();
    clearTimeout(armTimer);
    armTimer = 0;
    armed = false;
    button.classList.remove('is-armed');
    button.setAttribute('aria-pressed', 'false');
    button.textContent = idleLabel;
  };

  const scheduleDisarm = () => {
    clearTimeout(armTimer);
    armTimer = setTimeout(disarm, armMs);
  };

  const arm = () => {
    armed = true;
    button.classList.add('is-armed');
    button.setAttribute('aria-pressed', 'true');
    button.textContent = armedLabel;
    setProgress(0);
    scheduleDisarm();
  };

  const finishHold = () => {
    ignoreNextClick = true;
    setTimeout(() => { ignoreNextClick = false; }, 300);
    disarm();
    try { navigator.vibrate?.(35); } catch { /* ignore */ }
    onConfirm?.();
  };

  const startHold = () => {
    if (!armed || holding || button.disabled) return;
    clearTimeout(armTimer);
    armTimer = 0;
    holding = true;
    holdStart = performance.now();
    button.classList.add('is-holding');
    button.textContent = holdingLabel;
    setProgress(0);

    const step = () => {
      if (!holding) return;
      const p = (performance.now() - holdStart) / Math.max(1, holdMs);
      if (p >= 1) {
        setProgress(1);
        finishHold();
        return;
      }
      setProgress(p);
      holdRaf = requestAnimationFrame(step);
    };
    if (typeof requestAnimationFrame === 'function') {
      holdRaf = requestAnimationFrame(step);
    }
    // Backup wall-clock completion timer (also makes fake-timer unit tests deterministic).
    holdTimer = setTimeout(() => {
      if (!holding) return;
      setProgress(1);
      finishHold();
    }, holdMs);
  };

  const abortHold = () => {
    if (!holding) return;
    clearHold();
    ignoreNextClick = true;
    setTimeout(() => { ignoreNextClick = false; }, 250);
    if (armed) {
      button.textContent = armedLabel;
      scheduleDisarm();
    }
  };

  const onClick = e => {
    if (ignoreNextClick) {
      ignoreNextClick = false;
      e.preventDefault();
      return;
    }
    if (!armed) {
      arm();
    } else {
      // Quick tap while armed reminds the user to hold rather than deleting.
      scheduleDisarm();
    }
  };

  const onPointerDown = e => {
    if (!armed || button.disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointerId = e.pointerId ?? null;
    if (activePointerId != null) {
      try { button.setPointerCapture?.(activePointerId); } catch { /* ignore */ }
    }
    startHold();
  };

  // Confirmation can replace the button before the finger lifts. Consume the
  // armed touch so its compatibility click cannot activate the newly exposed row.
  const onTouchStart = e => {
    if (armed) e.preventDefault();
  };

  const onPointerEnd = e => {
    if (!holding) return;
    if (activePointerId != null && e.pointerId != null && e.pointerId !== activePointerId) return;
    abortHold();
  };

  const onKeyDown = e => {
    if (!armed || button.disabled) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.repeat || holding) return;
    activeKey = e.key;
    startHold();
  };

  const onKeyUp = e => {
    if (!holding || activeKey == null) return;
    if (e.key === activeKey) abortHold();
  };

  const onContextMenu = e => {
    if (armed || holding) e.preventDefault();
  };

  const onBlur = () => {
    if (holding) abortHold();
  };

  button.classList.add('bv-hold-btn');
  button.setAttribute('aria-pressed', 'false');
  button.textContent = idleLabel;
  setProgress(0);

  button.addEventListener('click', onClick);
  button.addEventListener('pointerdown', onPointerDown);
  button.addEventListener('touchstart', onTouchStart, { passive: false });
  button.addEventListener('pointerup', onPointerEnd);
  button.addEventListener('pointercancel', onPointerEnd);
  button.addEventListener('lostpointercapture', onPointerEnd);
  button.addEventListener('keydown', onKeyDown);
  button.addEventListener('keyup', onKeyUp);
  button.addEventListener('contextmenu', onContextMenu);
  button.addEventListener('blur', onBlur);

  return {
    reset: disarm,
    dispose() {
      disarm();
      button.removeEventListener('click', onClick);
      button.removeEventListener('pointerdown', onPointerDown);
      button.removeEventListener('touchstart', onTouchStart);
      button.removeEventListener('pointerup', onPointerEnd);
      button.removeEventListener('pointercancel', onPointerEnd);
      button.removeEventListener('lostpointercapture', onPointerEnd);
      button.removeEventListener('keydown', onKeyDown);
      button.removeEventListener('keyup', onKeyUp);
      button.removeEventListener('contextmenu', onContextMenu);
      button.removeEventListener('blur', onBlur);
    },
  };
}
