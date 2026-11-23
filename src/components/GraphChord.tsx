/**
 * GraphChord — insertion d'accords au clic sur un graphe interactif (vue Piano).
 *
 * Adapté de `play_chords/index.html` (« Modèle de Monde Interactif ») :
 * un réseau de nœuds animé par simulation de forces, avec liens primaires
 * bien visibles (notes communes) et liens secondaires en filigrane.
 *
 * Comportement (demande Eric) :
 * - PREMIER PLAN : les 24 accords triades (12 fondamentales × majeur/mineur) ;
 * - ROLL UP (molette ↑) pointé sur une triade → zoomIn vers l'accord + les
 *   variantes secondaires ARRIVENT par interpolation de mouvement (Cm → Cm7,
 *   Cm6, Cm9, Cm11…) et disparaissent de la même façon au rollDown (molette ↓) ;
 *   au rollUp, les variantes passent AU PREMIER PLAN en couleur vive (ambre)
 *   tandis que le reste du graphe (triades + liens) s'estompe en arrière-plan
 *   nuancé — seul le parent focalisé reste en pleine lumière ;
 * - CLIC sur un accord (triade ou variante) → insertion dans la grille ;
 * - SURVOL MAINTENU > 4 s sur un accord → pré-écoute EN BOUCLE : l'accord
 *   est joué comme une RONDE répétée avec toute l'instrumentation, dans la
 *   configuration de style contextuelle (groove, signature, walking, pistes)
 *   par le moteur MIDI du serveur — un anneau de progression entoure le
 *   nœud pendant le chrono ; la boucle s'arrête dès qu'on quitte le nœud ;
 * - molette sur le vide = zoom global · glisser un nœud = le déplacer ·
 *   glisser le fond = panorama.
 *
 * Zéro dépendance : simulation de forces maison (répulsion + ressorts de
 * liens + centrage + mouvement brownien permanent — le réseau « respire »),
 * zoom/pan interpolés, rendu canvas 2D.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  buildGraphChordData,
  fittedRadius,
  GRAPH_QUINT_CYCLE,
  GraphChordNode,
  nodeNoteNames,
  secondaryFontSize,
} from '../lib/graphChordData';

interface GraphChordProps {
  /** Insère l'accord (chiffrage, ex: "Cm7") dans la grille. */
  onPick: (label: string) => void;
  /** Survol > 4 s sur un accord → le jouer EN BOUCLE (toute l'instrumentation,
   *  style contextuel — câblé au moteur MIDI par le parent). */
  onPreview?: (label: string) => void;
  /** Arrête la pré-écoute en cours (survol terminé / changement de cible). */
  onPreviewStop?: () => void;
  /** Ferme le graphe. */
  onClose: () => void;
}

// ─── Types internes (simulation) ───────────────────────────────────────

interface SimNode {
  id: string;
  label: string;
  root: string;
  quality: string;
  minor: boolean;
  primary: boolean;
  notes: number[];
  parentId?: string;
  r: number;
  x: number; y: number;
  vx: number; vy: number;
  /** Position figée par le drag (null = libre). */
  fx: number | null; fy: number | null;
  /** Index de la variante dans la famille (orbite). */
  orbitIndex: number;
  orbitCount: number;
}

interface SimLink {
  source: string;
  target: string;
  notes: number[];
  secondary: boolean;
}

interface Transform { k: number; x: number; y: number; }

interface SimState {
  nodes: Map<string, SimNode>;
  primaryNodes: SimNode[];
  links: SimLink[];
  transform: Transform;
  zoomTarget: Transform;
  focusId: string | null;
  focusT: number;
  focusTarget: number;
  hoverId: string | null;
  /** Début du survol courant (performance.now) — null si rien sous la
   *  souris. Sert au déclenchement de la pré-écoute (> 4 s). */
  hoverSince: number | null;
  /** Pré-écoute déjà déclenchée pour le survol courant ? (une seule fois). */
  previewFired: boolean;
  /** Pré-écoute écartée par un rollDown (molette ↓) : ce survol ne
   *  redéclenchera pas tant qu'on ne change pas de nœud. */
  previewDismissed: boolean;
  dragNode: SimNode | null;
  dragMoved: boolean;
  pan: { sx: number; sy: number; tx0: number; ty0: number } | null;
  flashId: string | null;
  flashT: number;
  width: number;
  height: number;
}

// ─── Constantes de réglage ─────────────────────────────────────────────

const REPULSION = 4200;        // force de répulsion entre triades
const LINK_STIFFNESS = 0.012;  // raideur des ressorts de liens
const LINK_REST = 150;         // distance de repos (moins notes communes → plus loin)
const LINK_REST_WEAK = 185;    // liens filigrane (1 note commune)
const CENTER_PULL = 0.004;     // rappel vers le centre
const BROWNIAN = 0.09;         // agitation permanente (le réseau respire)
const DAMPING = 0.85;          // amortissement des vélocités
const ORBIT_RADIUS = 135;      // rayon de l'orbite des variantes (monde)
const FOCUS_ZOOM = 2.0;        // zoom du rollUp
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 5;
const FOCUS_EASE = 0.09;       // vitesse d'interpolation focusT / zoom
const PREVIEW_HOLD_MS = 4000;  // survol (sans bouger) → pré-écoute de l'accord
const CURVE_BOW = 0.14;        // courbure des liens (fraction de la distance)

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Interpolation douce (smoothstep) pour l'apparition des variantes. */
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Position d'orbite d'une variante autour de son parent (monde). */
function orbitPos(parent: SimNode, index: number, count: number): { x: number; y: number } {
  const angle = (index / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
  return {
    x: parent.x + Math.cos(angle) * ORBIT_RADIUS,
    y: parent.y + Math.sin(angle) * ORBIT_RADIUS,
  };
}

/** Point de contrôle d'une courbe de Bézier quadratique entre a et b : le
 *  milieu décalé perpendiculairement de CURVE_BOW × distance — les liens
 *  s'incurvent légèrement au lieu de rester des traits rigides. */
function bezierControl(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / d;
  const ny = dx / d;
  const bow = d * CURVE_BOW;
  return { x: (a.x + b.x) / 2 + nx * bow, y: (a.y + b.y) / 2 + ny * bow };
}

/** Point sur la quadratique à t ∈ [0, 1] (particules de flux). */
function bezierPoint(
  a: { x: number; y: number },
  c: { x: number; y: number },
  b: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

// ─── Composant ─────────────────────────────────────────────────────────

function GraphChord({ onPick, onClose, onPreview, onPreviewStop }: GraphChordProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<SimState | null>(null);
  const rafRef = useRef<number>(0);
  /** Callbacks de pré-écoute via refs (l'effet principal est monté une fois). */
  const onPreviewRef = useRef(onPreview);
  useEffect(() => { onPreviewRef.current = onPreview; }, [onPreview]);
  const onPreviewStopRef = useRef(onPreviewStop);
  useEffect(() => { onPreviewStopRef.current = onPreviewStop; }, [onPreviewStop]);
  /** Dernier accord inséré (feedback « ✓ » dans le bandeau). */
  const [lastInserted, setLastInserted] = useState<string | null>(null);
  /** Infobulle de survol (label + notes + action). */
  const [hint, setHint] = useState<{ label: string; notes: string } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // ── Construction du graphe ──
    const data = buildGraphChordData();
    const nodes = new Map<string, SimNode>();
    const primaryNodes: SimNode[] = [];
    const layoutOrder: GraphChordNode[] = [];
    for (const root of GRAPH_QUINT_CYCLE) {
      layoutOrder.push(
        data.primaries.find(n => n.root === root && !n.minor)!,
        data.primaries.find(n => n.root === root && n.minor)!,
      );
    }
    layoutOrder.forEach((n, i) => {
      const angle = (i / layoutOrder.length) * Math.PI * 2 - Math.PI / 2;
      const sim: SimNode = {
        ...n,
        x: Math.cos(angle) * 215,
        y: Math.sin(angle) * 215,
        vx: 0, vy: 0, fx: null, fy: null,
        orbitIndex: 0, orbitCount: 0,
        // Rayon ajusté : le cercle contient ENTIÈREMENT le chiffrage.
        r: fittedRadius(n.label, 17, 12.5),
      };
      nodes.set(sim.id, sim);
      primaryNodes.push(sim);
    });
    // Variantes secondaires (créées, positionnées sur leur parent — la
    // cinématique d'orbite les déploiera au rollUp).
    for (const p of primaryNodes) {
      const family = data.secondaries.get(p.id) ?? [];
      family.forEach((s, i) => {
        const sim: SimNode = {
          ...s,
          x: p.x, y: p.y, vx: 0, vy: 0, fx: null, fy: null,
          orbitIndex: i, orbitCount: family.length,
        };
        nodes.set(sim.id, sim);
      });
    }
    const links: SimLink[] = [
      ...data.primaryLinks.map(l => ({ ...l })),
      ...data.secondaryLinks.map(l => ({ ...l })),
    ];

    const sim: SimState = {
      nodes, primaryNodes, links,
      transform: { k: 1, x: 0, y: 0 },
      zoomTarget: { k: 1, x: 0, y: 0 },
      focusId: null, focusT: 0, focusTarget: 0,
      hoverId: null, hoverSince: null, previewFired: false, previewDismissed: false,
      dragNode: null, dragMoved: false,
      pan: null,
      flashId: null, flashT: 0,
      width: 0, height: 0,
    };
    simRef.current = sim;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      sim.width = canvas.clientWidth;
      sim.height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(sim.width * dpr));
      canvas.height = Math.max(1, Math.round(sim.height * dpr));
      // Recentre la vue si elle n'a jamais été touchée
      if (sim.transform.k === 1 && sim.zoomTarget.k === 1 && sim.focusId === null) {
        const cx = sim.width / 2;
        const cy = sim.height / 2;
        sim.transform.x = cx; sim.transform.y = cy;
        sim.zoomTarget.x = cx; sim.zoomTarget.y = cy;
      }
    };
    resize();
    window.addEventListener('resize', resize);

    // ── Conversion souris écran ↔ monde ──
    const toWorld = (mx: number, my: number) => {
      const t = sim.transform;
      return { x: (mx - t.x) / t.k, y: (my - t.y) / t.k };
    };

    // ── Hit test : variantes d'abord (si révélées), puis triades ──
    const nodeAt = (wx: number, wy: number): SimNode | null => {
      const focusFamily = sim.focusId ? sim.nodes.get(sim.focusId) : null;
      let best: SimNode | null = null;
      let bestD = Infinity;
      const test = (n: SimNode) => {
        const d = Math.hypot(n.x - wx, n.y - wy);
        if (d <= n.r + 7 && d < bestD) { best = n; bestD = d; }
      };
      if (sim.focusT > 0.35 && focusFamily) {
        for (const n of sim.nodes.values()) {
          if (n.primary || n.parentId !== sim.focusId) continue;
          test(n);
        }
      }
      for (const n of primaryNodes) test(n);
      return best;
    };

    // ── Focus (rollUp) / dé-focus (rollDown) ──
    // Le zoom cible passe à FOCUS_ZOOM (le nœud focalisé reste centré, cf.
    // boucle) ; au rollDown, retour à la vue normale (k = 1, monde centré).
    const beginFocus = (id: string) => {
      sim.focusId = id;
      sim.focusTarget = 1;
      sim.zoomTarget.k = FOCUS_ZOOM;
    };
    const endFocus = () => {
      sim.focusId = null;
      sim.focusTarget = 0;
      sim.zoomTarget.k = 1;
      sim.zoomTarget.x = sim.width / 2;
      sim.zoomTarget.y = sim.height / 2;
    };

    const zoomGlobal = (mx: number, my: number, factor: number) => {
      const t = sim.transform;
      const kNew = clamp(t.k * factor, MIN_ZOOM, MAX_ZOOM);
      const ratio = kNew / t.k;
      sim.zoomTarget.k = kNew;
      sim.zoomTarget.x = mx - (mx - t.x) * ratio;
      sim.zoomTarget.y = my - (my - t.y) * ratio;
      sim.transform.k = kNew;
      sim.transform.x = sim.zoomTarget.x;
      sim.transform.y = sim.zoomTarget.y;
    };

    // ── Wheel : rollUp / rollDown ──
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const w = toWorld(mx, my);
      const hit = nodeAt(w.x, w.y);
      const up = e.deltaY < 0;

      if (up) {
        if (sim.focusId) return;              // déjà focus : molette ↑ = neutre
        if (hit && hit.primary) {
          beginFocus(hit.id);                  // rollUp sur une triade → zoom + variantes
        } else {
          zoomGlobal(mx, my, 1.18);            // rollUp sur le vide → zoom global
        }
      } else {
        // RollDown (molette ↓) : coupe la pré-écoute si elle tourne, et ce
        // survol ne la redéclenchera pas (previewDismissed) tant qu'on ne
        // change pas de nœud. Puis retour focus ou zoom global.
        if (sim.previewFired) onPreviewStopRef.current?.();
        sim.previewFired = false;
        sim.previewDismissed = sim.hoverId !== null;
        if (sim.focusId) {
          endFocus();
        } else {
          zoomGlobal(mx, my, 1 / 1.18);
        }
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // ── Souris : drag nœud / panorama / clic = insertion ──
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const w = toWorld(mx, my);
      const hit = nodeAt(w.x, w.y);
      if (hit) {
        hit.fx = hit.x; hit.fy = hit.y;
        sim.dragNode = hit;
        sim.dragMoved = false;
      } else {
        sim.pan = { sx: mx, sy: my, tx0: sim.transform.x, ty0: sim.transform.y };
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      if (sim.dragNode) {
        const w = toWorld(mouseX, mouseY);
        const n = sim.dragNode;
        n.fx = w.x; n.fy = w.y;
        if (Math.hypot(w.x - n.x, w.y - n.y) > 6) sim.dragMoved = true;
      } else if (sim.pan) {
        sim.transform.x = sim.pan.tx0 + (mouseX - sim.pan.sx);
        sim.transform.y = sim.pan.ty0 + (mouseY - sim.pan.sy);
        sim.zoomTarget.x = sim.transform.x;
        sim.zoomTarget.y = sim.transform.y;
      } else {
        const w = toWorld(mouseX, mouseY);
        const hit = nodeAt(w.x, w.y);
        const newId = hit ? hit.id : null;
        if (newId !== sim.hoverId) {
          // Changement de cible (ou sortie) : une pré-écoute en boucle sur
          // l'ancien nœud s'arrête, le chrono du nouveau repart à zéro.
          if (sim.previewFired) onPreviewStopRef.current?.();
          sim.hoverId = newId;
          sim.hoverSince = newId ? performance.now() : null;
          sim.previewFired = false;
          sim.previewDismissed = false;
        }
        canvas.style.cursor = hit ? 'pointer' : 'default';
      }
    };
    const onMouseUp = () => {
      if (sim.dragNode) {
        const n = sim.dragNode;
        if (!sim.dragMoved) {
          onPick(n.label);
          sim.flashId = n.id;
          sim.flashT = 1;
          setLastInserted(n.label);
        }
        n.fx = null; n.fy = null;
        sim.dragNode = null;
      }
      sim.pan = null;
    };
    const onMouseLeave = () => {
      if (sim.previewFired) onPreviewStopRef.current?.();
      sim.hoverId = null;
      sim.hoverSince = null;
      sim.previewFired = false;
      sim.previewDismissed = false;
      if (!sim.dragNode) canvas.style.cursor = 'default';
    };
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('mouseleave', onMouseLeave);

    // ── Boucle : simulation + dessin ──
    const tick = () => {
      const t = sim.transform;

      // Interpolations douces (focusT, zoom)
      sim.focusT += (sim.focusTarget - sim.focusT) * FOCUS_EASE;
      if (sim.focusT < 0.001 && sim.focusTarget === 0) sim.focusT = 0;

      const kNew = t.k + (sim.zoomTarget.k - t.k) * FOCUS_EASE;
      t.k = kNew;
      // Cible du zoom en focus : le nœud focalisé reste centré (il bouge
      // avec la simulation) ; sinon la cible panoramique.
      if (sim.focusId) {
        const f = sim.nodes.get(sim.focusId);
        if (f) {
          sim.zoomTarget.x = sim.width / 2 - f.x * sim.zoomTarget.k;
          sim.zoomTarget.y = sim.height / 2 - f.y * sim.zoomTarget.k;
        }
      }
      t.x += (sim.zoomTarget.x - t.x) * FOCUS_EASE;
      t.y += (sim.zoomTarget.y - t.y) * FOCUS_EASE;

      // ── Simulation de forces (triades uniquement) ──
      const nodes = primaryNodes;
      const n = nodes.length;
      // Répulsion
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = nodes[i]; const b = nodes[j];
          let dx = b.x - a.x; let dy = b.y - a.y;
          let d2 = dx * dx + dy * dy;
          if (d2 < 1) { dx = (Math.random() - 0.5); dy = (Math.random() - 0.5); d2 = 1; }
          const d = Math.sqrt(d2);
          const f = REPULSION / d2;
          const fx = (dx / d) * f;
          const fy = (dy / d) * f;
          a.vx -= fx; a.vy -= fy;
          b.vx += fx; b.vy += fy;
        }
      }
      // Ressorts de liens primaires (les variantes sont cinématiques)
      for (const l of sim.links) {
        const a = sim.nodes.get(l.source);
        const b = sim.nodes.get(l.target);
        if (!a || !b) continue;
        if (!a.primary || !b.primary) continue;
        const rest = l.notes.length >= 2 ? LINK_REST - l.notes.length * 14 : LINK_REST_WEAK;
        const dx = b.x - a.x; const dy = b.y - a.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const f = (d - rest) * LINK_STIFFNESS;
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.vx += fx; a.vy += fy;
        b.vx -= fx; b.vy -= fy;
      }
      // Rappel au centre + mouvement brownien + intégration
      for (const node of nodes) {
        node.vx += (0 - node.x) * CENTER_PULL + (Math.random() - 0.5) * BROWNIAN;
        node.vy += (0 - node.y) * CENTER_PULL + (Math.random() - 0.5) * BROWNIAN;
        if (node.fx === null) { node.x += node.vx; node.y += node.vy; }
        node.vx *= DAMPING; node.vy *= DAMPING;
      }
      // Variantes : position cinématique sur l'orbite (interpolée du parent)
      if (sim.focusId) {
        const parent = sim.nodes.get(sim.focusId);
        if (parent) {
          const e = smooth(sim.focusT);
          for (const v of sim.nodes.values()) {
            if (v.primary || v.parentId !== sim.focusId) continue;
            const o = orbitPos(parent, v.orbitIndex, v.orbitCount);
            v.x = parent.x + (o.x - parent.x) * e;
            v.y = parent.y + (o.y - parent.y) * e;
          }
        }
      }
      if (sim.flashT > 0) sim.flashT -= 0.05;

      // ── Pré-écoute : survol > 4 s sur un accord → joué en ronde (une
      //     seule fois par survol, via le moteur MIDI du parent) ──
      if (sim.hoverId && sim.hoverSince !== null && !sim.previewFired && !sim.previewDismissed) {
        const held = performance.now() - sim.hoverSince;
        if (held >= PREVIEW_HOLD_MS) {
          sim.previewFired = true;
          const n = sim.nodes.get(sim.hoverId);
          if (n) onPreviewRef.current?.(n.label);
        }
      }

      draw(ctx, sim, primaryNodes);
      rafRef.current = requestAnimationFrame(tick);
    };

    const draw = (
      g: CanvasRenderingContext2D,
      s: SimState,
      primaries: SimNode[],
    ) => {
      const dpr = window.devicePixelRatio || 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Fond — suit le thème (variable CSS lue à chaque image : le canvas
      // est redessiné en continu, la bascule est donc immédiate).
      g.fillStyle = getComputedStyle(document.documentElement)
        .getPropertyValue('--c-bg-2').trim() || '#070b13';
      g.fillRect(0, 0, s.width, s.height);
      // Vignette douce
      const vg = g.createRadialGradient(
        s.width / 2, s.height / 2, 0,
        s.width / 2, s.height / 2, Math.max(s.width, s.height) * 0.75,
      );
      vg.addColorStop(0, 'rgba(30, 60, 110, 0.16)');
      vg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = vg;
      g.fillRect(0, 0, s.width, s.height);

      g.save();
      g.translate(s.transform.x, s.transform.y);
      g.scale(s.transform.k, s.transform.k);

      const time = performance.now() * 0.00025;
      const byId = (id: string) => s.nodes.get(id);
      const focusFamily = s.focusId ? s.nodes.get(s.focusId) : null;
      // Progression douce du focus (0 → 1) : pilote l'apparition des variantes
      // ET l'atténuation de l'arrière-plan (triades + liens).
      const e = smooth(s.focusT);
      const dimF = 1 - 0.72 * e;   // facteur d'atténuation global de l'arrière-plan

      // ── Liens primaires (bien visibles) + filigrane (1 note) ──
      for (const l of s.links) {
        if (l.secondary) continue;
        const a = byId(l.source); const b = byId(l.target);
        if (!a || !b) continue;
        const strong = l.notes.length >= 2;
        const ctrl = bezierControl(a, b);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.quadraticCurveTo(ctrl.x, ctrl.y, b.x, b.y);
        if (strong) {
          // Double passe pour la finesse : halo large très doux + trait fin
          // en dégradé (cyan pâle → profond) le long de la courbe.
          const grad = g.createLinearGradient(a.x, a.y, b.x, b.y);
          grad.addColorStop(0, `rgba(${Math.round(140 * dimF)}, ${Math.round(235 * dimF)}, 255, ${0.42 * dimF})`);
          grad.addColorStop(1, `rgba(${Math.round(50 * dimF)}, ${Math.round(150 * dimF)}, ${Math.round(235 * dimF)}, ${0.30 * dimF})`);
          g.lineWidth = 3.2;
          g.strokeStyle = `rgba(80, 190, 255, ${0.07 * dimF})`;
          g.stroke();
          g.lineWidth = 0.85;
          g.strokeStyle = grad;
          g.stroke();
          // Particules de flux le long de la courbe (comme l'original) —
          // estompées pendant le focus
          if (dimF > 0.15) {
            const speed = 0.08 + (a.r + b.r) / 220 * 0.1;
            const pos = (time * speed) % 1;
            const p = bezierPoint(a, ctrl, b, pos);
            g.beginPath();
            g.fillStyle = pos < 0.5
              ? `rgba(0, 120, 255, ${0.8 * dimF})`
              : `rgba(80, 255, 160, ${0.8 * dimF})`;
            g.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
            g.fill();
          }
        } else {
          g.lineWidth = 0.45;
          g.strokeStyle = `rgba(255, 90, 220, ${0.09 * dimF})`;
          g.stroke();
        }
      }

      // ── Liens secondaires (filigrane, variantes du focus) ──
      if (s.focusT > 0.02 && focusFamily) {
        g.setLineDash([4, 4]);
        for (const l of s.links) {
          if (!l.secondary || l.source !== s.focusId) continue;
          const b = byId(l.target);
          if (!b) continue;
          g.beginPath();
          g.moveTo(focusFamily.x, focusFamily.y);
          g.lineTo(b.x, b.y);
          g.lineWidth = 0.8;
          g.strokeStyle = `rgba(255, 205, 110, ${0.38 * s.focusT})`;
          g.stroke();
        }
        g.setLineDash([]);
      }

      // ── Nœuds primaires : pleine lumière à vide ; en ARRIÈRE-PLAN nuancé
      //     pendant le focus (sauf le parent focalisé, qui reste au centre) ──
      const focusActive = s.focusT > 0.02 && focusFamily;
      for (const p of primaries) {
        if (focusActive && s.focusId !== p.id) {
          drawNode(g, p, s, 1 - 0.72 * e, p.r, p.label, 'dim');
        } else {
          drawNode(g, p, s, 1, p.r, p.label, 'normal');
        }
      }

      // ── Nœuds secondaires : AU PREMIER PLAN (dessinés en dernier), couleur
      //     vive (ambre) ; position smoothstep depuis le parent + alpha = focusT ──
      if (focusActive) {
        for (const v of s.nodes.values()) {
          if (v.primary || v.parentId !== s.focusId) continue;
          drawNode(g, v, s, s.focusT, v.r, v.label, 'vivid');
        }
      }

      // ── Pré-écoute : anneau de progression pendant le survol maintenu
      //     (4 s), puis cercle vert pointillé une fois l'accord joué ──
      if (s.hoverId && s.hoverSince !== null && !s.previewFired && !s.previewDismissed) {
        const n = s.nodes.get(s.hoverId);
        if (n) {
          const held = performance.now() - s.hoverSince;
          const t = Math.min(1, held / PREVIEW_HOLD_MS);
          if (t > 0.02) {
            g.beginPath();
            g.arc(n.x, n.y, n.r + 6, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2);
            g.strokeStyle = 'rgba(120, 230, 255, 0.85)';
            g.lineWidth = 1.6;
            g.lineCap = 'round';
            g.stroke();
          }
        }
      } else if (s.hoverId && s.previewFired) {
        const n = s.nodes.get(s.hoverId);
        if (n) {
          g.beginPath();
          g.arc(n.x, n.y, n.r + 6, 0, Math.PI * 2);
          g.strokeStyle = 'rgba(120, 255, 180, 0.5)';
          g.lineWidth = 1.4;
          g.setLineDash([3, 4]);
          g.stroke();
          g.setLineDash([]);
        }
      }

      g.restore();

      // ── Flash d'insertion (halo vert, écran) ──
      if (s.flashId && s.flashT > 0) {
        const f = s.nodes.get(s.flashId);
        if (f) {
          const sx = f.x * s.transform.k + s.transform.x;
          const sy = f.y * s.transform.k + s.transform.y;
          const rr = (f.r + 8 + (1 - s.flashT) * 26) * s.transform.k;
          g.beginPath();
          g.strokeStyle = `rgba(60, 255, 130, ${s.flashT * 0.9})`;
          g.lineWidth = 2.5;
          g.arc(sx, sy, rr, 0, Math.PI * 2);
          g.stroke();
        }
      }
    };

    const drawNode = (
      g: CanvasRenderingContext2D,
      node: SimNode,
      s: SimState,
      alpha: number,
      r: number,
      label: string,
      style: 'normal' | 'dim' | 'vivid' = 'normal',
    ) => {
      const focused = s.focusId === node.id;
      const hovered = s.hoverId === node.id;
      if (alpha <= 0.02) return;
      // Couleur de base selon le rôle : variante vive (ambre) au premier plan,
      // triade normale (cyan/violet), ou triade assombrie en arrière-plan.
      let base: string;
      if (style === 'vivid') base = '255, 190, 64';
      else if (node.primary) base = node.minor ? '100, 90, 230' : '60, 180, 255';
      else base = '140, 160, 200';
      if (style === 'dim') {
        const [rr, gg, bb] = base.split(',').map(x => Math.round(parseFloat(x) * 0.42));
        base = `${rr}, ${gg}, ${bb}`;
      }
      // Halo radial
      const grad = g.createRadialGradient(node.x, node.y, 0, node.x, node.y, r * 1.6);
      grad.addColorStop(0, `rgba(${base}, ${style === 'vivid' ? 0.9 : 0.75 * alpha})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.beginPath();
      g.fillStyle = grad;
      g.arc(node.x, node.y, r * 1.6, 0, Math.PI * 2);
      g.fill();
      // Cercle
      g.beginPath();
      g.arc(node.x, node.y, r, 0, Math.PI * 2);
      if (focused) {
        g.fillStyle = `rgba(40, 120, 200, ${0.85 * alpha})`;
        g.fill();
        g.strokeStyle = `rgba(120, 230, 255, ${alpha})`;
        g.lineWidth = 2.5;
      } else if (hovered) {
        g.fillStyle = `rgba(255, 215, 120, ${0.9 * alpha})`;
        g.fill();
        g.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
        g.lineWidth = 2;
      } else if (style === 'vivid') {
        g.fillStyle = `rgba(255, 166, 36, ${0.94 * alpha})`;
        g.fill();
        g.strokeStyle = `rgba(255, 242, 186, ${0.92 * alpha})`;
        g.lineWidth = 1.6;
      } else if (style === 'dim') {
        g.fillStyle = `rgba(42, 62, 100, ${0.5 * alpha})`;
        g.fill();
        g.strokeStyle = `rgba(150, 170, 205, ${0.38 * alpha})`;
        g.lineWidth = 1;
      } else {
        g.fillStyle = `rgba(70, 110, 170, ${0.55 * alpha})`;
        g.fill();
        g.strokeStyle = `rgba(220, 235, 255, ${0.55 * alpha})`;
        g.lineWidth = 1;
      }
      g.stroke();
      // Label — les variantes adaptent leur police à la longueur du
      // chiffrage (les cercles ajustés contiennent alors tout le texte).
      const fontSize = focused ? 17 : hovered ? 15 : (node.primary ? 12.5 : secondaryFontSize(label));
      g.font = `600 ${fontSize}px 'Segoe UI', system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = `rgba(255, 255, 255, ${0.95 * alpha})`;
      g.fillText(label, node.x, node.y);
      // Petit repère « clic = insérer » sous le nœud survolé
      if (hovered) {
        g.font = '9px monospace';
        g.fillStyle = `rgba(140, 255, 180, ${0.8 * alpha})`;
        g.fillText('cliquer = insérer', node.x, node.y + r + 13);
      }
    };

    // ── Infobulle (React state, mise à jour seulement quand elle change) ──
    const hintTimer = setInterval(() => {
      const s = simRef.current;
      if (!s) return;
      const h = s.hoverId ? s.nodes.get(s.hoverId) : null;
      setHint(prev => {
        if (!h) return prev ? null : prev;
        const next = { label: h.label, notes: nodeNoteNames(h) };
        if (prev && prev.label === next.label && prev.notes === next.notes) return prev;
        return next;
      });
    }, 120);
    // Nettoyage du hint quand plus rien sous la souris
    const cleanupHint = setInterval(() => {
      const s = simRef.current;
      if (s && s.hoverId === null) setHint(null);
    }, 400);

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      if (simRef.current?.previewFired) onPreviewStopRef.current?.();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      clearInterval(hintTimer);
      clearInterval(cleanupHint);
      simRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[var(--c-bg-2)]">
      {/* Bandeau */}
      <div className="flex items-center gap-3 px-4 py-2.5 bg-gray-900/90 border-b border-gray-800 shrink-0">
        <span className="text-lg select-none" title="Graphe d'accords interactif">🕸️</span>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-bold text-white">GraphChord</div>
          <div className="text-[10px] text-gray-500 truncate">
            Insertion d'accords au clic — 24 triades · molette ↑ = variantes · survol 4 s = écouter
          </div>
        </div>
        {lastInserted && (
          <span className="shrink-0 text-[10px] font-bold text-green-400 bg-green-900/40 border border-green-700/40 rounded-md px-2 py-1">
            ✓ {lastInserted} inséré
          </span>
        )}
        <button
          onClick={onClose}
          className="shrink-0 w-8 h-8 rounded-lg bg-gray-800 text-gray-400 border border-gray-700 hover:text-white hover:border-gray-500 transition-colors flex items-center justify-center"
          title="Fermer le graphe"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Canvas */}
      <div className="relative flex-1 min-h-0">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
        {hint && (
          <div className="absolute top-3 left-3 pointer-events-none bg-black/70 border border-gray-700 rounded-lg px-3 py-2 max-w-[280px]">
            <div className="text-sm font-bold text-cyan-300 font-mono">{hint.label}</div>
            <div className="text-[10px] text-gray-400 font-mono mt-0.5">{hint.notes}</div>
            <div className="text-[10px] text-green-400/90 mt-1">🖱️ cliquer = insérer dans la grille</div>
          </div>
        )}
      </div>

      {/* Instructions */}
      <div className="px-4 py-2 bg-gray-900/90 border-t border-gray-800 text-[10px] text-gray-500 shrink-0 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>🖱️ <b className="text-gray-300">Clic</b> sur un accord = l'insérer (1 ronde)</span>
        <span>⏱️ <b className="text-gray-300">Survol 4 s</b> = pré-écoute en boucle (toute l'instrumentation)</span>
        <span>⬆️ <b className="text-gray-300">Molette ↑</b> sur une triade = zoom + variantes (Cm7, Cm6…)</span>
        <span>⬇️ <b className="text-gray-300">Molette ↓</b> = revenir</span>
        <span>✋ <b className="text-gray-300">Glisser</b> un nœud = le déplacer · le fond = panorama</span>
        <span>🔍 Molette sur le vide = zoom global</span>
      </div>
    </div>
  );
}

export default memo(GraphChord);
