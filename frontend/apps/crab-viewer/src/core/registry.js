export const modules = {
  'structure-explorer': { name: '结构拆解', load: () => import('../modules/structure-explorer') },
  wiring: { name: '接线追踪', load: () => import('../modules/wiring') },
  motion: { name: '运动', load: () => import('../modules/motion') },
  assembly: { name: '装配时间线', load: () => import('../modules/assembly') },
  diagnostics: { name: '诊断', load: () => import('../modules/diagnostics') },
  tour: { name: '自动导览', load: () => import('../modules/tour') },
};
