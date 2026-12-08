export interface Part {
  id: string;
  name: string;
  node?: string;
  layer: string;
  model?: string;
  description?: string;
  explodedPosition?: number[];
  offset?: number[];
  bom?: string[];
}
export interface Wire {
  id: string;
  from: string;
  to: string;
  route: string[];
  note?: string;
  voltage?: string;
}
export interface Joint {
  name: string;
  parent: string;
  child: string;
  xyz: number[];
  rpy: number[];
  axis?: number[];
  index?: number;
  sign?: number;
  preview?: number;
}
export interface Motion {
  id: string;
  name: string;
  asset: string;
}
export interface AssemblyStep {
  id: string;
  title: string;
  parts: string[];
  instruction: string;
  check: string;
}
export interface Diagnostic {
  id: string;
  title: string;
  parts: string[];
  check: string;
  resolution: string;
}
export interface SceneAPI {
  focusPart(id: string | null): void;
  highlightParts(ids: string[]): void;
  setExplode(amount: number): void;
  setCamera(view: 'iso' | 'front' | 'top'): void;
  traceSignal(ids: string[]): void;
  playMotion(id: string | null): void;
  setVisible(ids: string[]): void;
}
export interface RobotManifest {
  id: string;
  name: string;
  revision: string;
  description: string;
  model: string;
  parts: Part[];
  wires: Wire[];
  joints: Joint[];
  motions: Motion[];
  lessons: { id: string; name: string; parts: string[]; href: string }[];
  motionNote?: string;
  hardware?: {
    asset: string;
    attachments?: {
      parent: string;
      template: string;
      name: string;
      offset: number[];
      yaw?: number;
      minExplode?: number;
    }[];
    groups: Record<string, [string, number, number, number, number?, number?][]>;
    transfer?: { from: string; to: string; materials: string[] }[];
  };
  rig?: { model: string; base: string; previewHeight: number };
  assembly: AssemblyStep[];
  diagnostics: Diagnostic[];
  traces: { id: string; name: string; route: string[]; note: string }[];
  tour: { title: string; parts: string[]; text: string; explode?: number; trace?: string }[];
  bom: { id: string; name: string; model?: string; quantity: string }[];
  resources?: { name: string; href: string }[];
}
