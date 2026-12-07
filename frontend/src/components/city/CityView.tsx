import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { CityScene } from './CityScene';
import { usePower } from '../../context/PowerContext';
import type { City3DProps } from './City3D';

// three.js is only downloaded when the 3D city is actually shown
const City3D = lazy(() => import('./City3D'));

const PREF_KEY = 'palmind.city.mode';

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2')) || !!c.getContext('webgl');
  } catch {
    return false;
  }
}

export function preferredCityMode(): '3d' | '2d' {
  try {
    const saved = localStorage.getItem(PREF_KEY);
    if (saved === '2d' || saved === '3d') return saved;
  } catch {
    /* ignore */
  }
  return webglAvailable() ? '3d' : '2d';
}

/** If WebGL fails at run time (old tablet, driver crash) fall back to the 2D city. */
class Fallback3D extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Shows the real 3D city when the device supports it, otherwise the animated 2D city. */
export function CityView(props: City3DProps & { allowToggle?: boolean }) {
  const [chosen, setMode] = useState<'3d' | '2d'>(preferredCityMode);
  const { powerSave } = usePower();
  const mode = powerSave ? '2d' : chosen; // power-save: the light 2D city, the 3D one drains the battery
  const flat = <CityScene {...props} />;
  const toggle = () => {
    const next = mode === '3d' ? '2d' : '3d';
    try {
      localStorage.setItem(PREF_KEY, next);
    } catch {
      /* ignore */
    }
    setMode(next);
  };
  return (
    // `isolate` keeps the 3D labels (DOM overlays) inside the city layer, under page content
    <div className="relative isolate h-full w-full">
      {mode === '3d' ? (
        <Fallback3D fallback={flat}>
          <Suspense fallback={flat}>
            <City3D {...props} />
          </Suspense>
        </Fallback3D>
      ) : (
        flat
      )}
      {props.allowToggle && !powerSave && (
        <button
          className="btn btn-ghost absolute bottom-20 z-10 !px-3 !py-1.5 text-xs ltr:right-3 rtl:left-3 xl:bottom-4"
          onClick={toggle}
          aria-label={mode === '3d' ? 'Switch to 2D city' : 'Switch to 3D city'}
          data-no-speak
        >
          {mode === '3d' ? '2D' : '3D'}
        </button>
      )}
    </div>
  );
}
