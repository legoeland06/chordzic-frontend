// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  controlLabel,
  controlZone,
  controlId,
  record,
  flush,
  setTelemetryEnabled,
  initTelemetry,
  stopTelemetry,
  __resetTelemetryForTests,
} from './telemetry';

beforeEach(() => {
  __resetTelemetryForTests();
  localStorage.clear();
  vi.restoreAllMocks();
});
afterEach(() => {
  __resetTelemetryForTests();
  vi.unstubAllGlobals();
});

describe('telemetry — identification des contrôles', () => {
  it('data-tel prioritaire, sinon aria-label / title / texte', () => {
    document.body.innerHTML = `
      <div data-tel-zone="transport">
        <button id="a" title="Lire">▶</button>
        <button id="b" aria-label="Stop">X</button>
        <button id="c" data-tel="Play!">y</button>
      </div>`;
    const q = (s: string) => document.querySelector(s)!;
    expect(controlLabel(q('#a'))).toBe('Lire');
    expect(controlLabel(q('#b'))).toBe('Stop');
    expect(controlLabel(q('#c'))).toBe('Play!');
    expect(controlZone(q('#a'))).toBe('transport');
    expect(controlId(q('#a'))).toBe('transport|Lire');
  });

  it('zone déduite de data-panel-id, vide sinon', () => {
    document.body.innerHTML = `<div data-panel-id="p1"><button>Zap</button></div><button id="libre">W</button>`;
    expect(controlZone(document.querySelector('button')!)).toBe('panel:p1');
    expect(controlZone(document.querySelector('#libre')!)).toBe('');
    expect(controlId(document.querySelector('#libre')!)).toBe('W');
  });
});

describe('telemetry — collecte et envoi', () => {
  it('record() agrège, flush() envoie un lot (compteurs)', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return { ok: true } as unknown as Response;
      }),
    );
    record('click', 'transport|Lire');
    record('click', 'transport|Lire');
    await flush();
    expect(calls.length).toBe(1);
    expect(calls[0].url).toContain('/telemetry');
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.events).toHaveLength(2);
    expect(body.events[0]).toEqual({ kind: 'click', id: 'transport|Lire' });
  });

  it('désactivée → rien n’est compté ni envoyé', async () => {
    setTelemetryEnabled(false);
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    record('click', 'x');
    await flush();
    expect(f).not.toHaveBeenCalled();
  });

  it('un clic réel sur un bouton est capté (écouteur global)', async () => {
    document.body.innerHTML = `<div data-tel-zone="z"><button title="Bouton X">ok</button></div>`;
    initTelemetry();
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        sent.push(String(init.body));
        return { ok: true } as unknown as Response;
      }),
    );
    document.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();
    stopTelemetry();
    const body = JSON.parse(sent[0]);
    expect(body.events).toEqual([{ kind: 'click', id: 'z|Bouton X' }]);
  });

  it('un changement de curseur est compté comme « range »', async () => {
    document.body.innerHTML = `<div data-tel-zone="reggae"><input type="range" title="Fréquence des fills" value="25"></div>`;
    initTelemetry();
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        sent.push(String(init.body));
        return { ok: true } as unknown as Response;
      }),
    );
    const r = document.querySelector('input')!;
    r.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    stopTelemetry();
    const body = JSON.parse(sent[0]);
    expect(body.events[0]).toEqual({ kind: 'range', id: 'reggae|Fréquence des fills' });
  });
});
