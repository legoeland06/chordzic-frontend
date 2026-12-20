// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { AutomationFader } from './AutomationFader';
import MixerTab from './tabs/MixerTab';
import { resetPlayhead, setPlayheadPosition } from '../../lib/playhead';
import type { AutomationCurve } from '../../lib/automation';

let root: Root | null = null;
afterEach(() => {
  if (root) { act(() => root!.unmount()); root = null; }
  document.body.innerHTML = '';
  resetPlayhead();
});

function renderFader(curve: AutomationCurve | undefined, visualize: boolean) {
  root = createRoot(document.body);
  act(() => {
    root!.render(
      <AutomationFader
        volume={80}
        level={0.25}
        onVolume={vi.fn()}
        curve={curve}
        visualize={visualize}
      />,
    );
  });
}

const CURVE: AutomationCurve = {
  enabled: true,
  points: [{ beat: 0, value: 0 }, { beat: 8, value: 127 }],
};

describe('AutomationFader — fader piloté par la courbe de volume', () => {
  it('suit la tête de lecture quand la visualisation est active', () => {
    setPlayheadPosition(4);
    renderFader(CURVE, true);
    expect(document.querySelector('[data-testid="fader-value"]')?.textContent).toBe('64');
    expect((document.querySelector('[data-testid="fader-cursor"]') as HTMLElement).style.bottom).toBe('50%');
    act(() => setPlayheadPosition(8));
    expect(document.querySelector('[data-testid="fader-value"]')?.textContent).toBe('127');
    expect((document.querySelector('[data-testid="fader-cursor"]') as HTMLElement).style.bottom).toBe('100%');
  });

  it('reste au volume manuel quand la visualisation est inactive ou la courbe désactivée', () => {
    setPlayheadPosition(4);
    renderFader(CURVE, false);
    expect(document.querySelector('[data-testid="fader-value"]')?.textContent).toBe('80');
    act(() => root!.unmount());
    root = null;
    renderFader({ ...CURVE, enabled: false }, true);
    expect(document.querySelector('[data-testid="fader-value"]')?.textContent).toBe('80');
  });
});

describe('MixerTab — visualisation des automations (pistes + Master)', () => {
  it('applique les courbes MIDI, audio et Master aux faders', () => {
    setPlayheadPosition(4);
    const noop = () => {};
    root = createRoot(document.body);
    act(() => {
      root!.render(
        <MixerTab
          tracks={[{ channel: 0, label: 'Lead', program: 51, volume: 10, mute: false }]}
          soloOn={false}
          effectiveMute={() => false}
          mixerWideOf={() => false}
          toggleMixerWide={noop}
          levels={{}}
          audioLevels={{}}
          audioRecState="off"
          audioRecTarget={null}
          audioRecLevel={0}
          audioTracks={[{ id: 'a1', name: 'Audio', volume: 20, mute: false, clips: [] }]}
          audioTakes={[]}
          expandedCh={null}
          toggleExpanded={noop}
          drumKitNames={[]}
          trackColor={() => '#fff'}
          setShowDrumKit={noop as never}
          onAddTrack={noop}
          onDuplicateTrack={noop}
          onRemoveTrack={noop}
          onUpdateTrack={noop}
          onAddAudioTrack={noop}
          onRemoveAudioTrack={noop}
          onUpdateAudioTrack={noop}
          masterVolume={100}
          onMasterVolume={noop}
          visualizeAutomation
          automation={{
            '0': { volume: { enabled: true, points: [{ beat: 0, value: 0 }, { beat: 8, value: 127 }] } },
            'a:a1': { volume: { enabled: true, points: [{ beat: 0, value: 100 }, { beat: 8, value: 100 }] } },
            master: { volume: { enabled: true, points: [{ beat: 0, value: 20 }, { beat: 8, value: 100 }] } },
          }}
        />,
      );
    });
    const values = Array.from(document.querySelectorAll('[data-testid="fader-value"]')).map(e => e.textContent);
    expect(values).toEqual(['64', '100', '60']);
  });
});
