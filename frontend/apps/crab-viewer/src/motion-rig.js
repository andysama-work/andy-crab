import {loadRig} from './core/rig';
export {motionSample} from './core/rig';
import donorUrl from './assets/models/jumper.glb?url';
import rig from './motion-data/rig.json';

const actuatorName = { LF: '左钳', RF: '右钳', LM: '左中腿', LR: '左后腿', RM: '右中腿', RR: '右后腿' };
export const actuators = rig.joints.filter((joint) => joint.axis).map((joint) => {
  const [side, index] = joint.name.split('_');
  const role = (side.endsWith('F') ? ['肩部摆转', '肩部抬落', '前臂转动', '钳腕俯仰', '钳口开合'] :
    ['髋部摆转', '大腿抬落', '小腿屈伸'])[Number(index[1])];
  return { ...joint, label: actuatorName[side] + ' · ' + role };
});

export async function loadMotionRig(){
  const result=await loadRig(donorUrl,rig);
  result.object.scale.setScalar(5.6*1.38);
  result.object.position.y=-.155*5.6;
  return {...result,legAnchor:result.links.get('RM_thigh_link'),rearLegAnchor:result.links.get('RR_thigh_link')};
}
