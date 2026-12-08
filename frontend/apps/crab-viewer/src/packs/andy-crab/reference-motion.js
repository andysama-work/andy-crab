import rig from '../../motion-data/rig.json';
import model from '../../assets/models/jumper.glb?url';
const clips = import.meta.glob('../../motion-data/*.json', { query: '?url', import: 'default', eager: true });
export const kinematics = { base: rig.base, previewHeight: rig.previewHeight, model };
export const joints = rig.joints;
export const motions = Object.entries({
  walk: '行走',
  hello: '挥手',
  paw: '抬爪',
  bow: '鞠躬',
  salute: '敬礼',
}).map(([id, name]) => ({ id, name, asset: clips['../../motion-data/' + id + '.json'] }));
