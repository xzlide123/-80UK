export type BikeSystemId =
  | 'all'
  | 'frame_cockpit'
  | 'fork_headset'
  | 'drivetrain'
  | 'brakes'
  | 'wheels';

export type PartId =
  | 'frame'
  | 'fork'
  | 'headset'
  | 'handlebar'
  | 'saddle_post'
  | 'front_wheel'
  | 'rear_wheel'
  | 'front_brake'
  | 'rear_brake'
  | 'bottom_bracket'
  | 'crankset'
  | 'cassette'
  | 'rear_derailleur'
  | 'chain';

export interface CameraFocus {
  position: [number, number, number];
  target: [number, number, number];
}

export interface BikePartSpec {
  id: PartId;
  orderIndex: number;
  name: string;
  englishName: string;
  modelSpec: string;
  system: Exclude<BikeSystemId, 'all'>;
  systemLabel: string;
  summary: string;
  memoryCue: string;
  torqueSpec: string;
  tools: string[];
  lubrication: string;
  cleaningGuide: string;
  warning: string;
  explodedStack: string[];
  disassemblySteps: string[];
  explodeVector: [number, number, number];
  cameraFocus: CameraFocus;
}

export interface MaintenanceStep {
  id: string;
  title: string;
  durationMin: number;
  focusParts: PartId[];
  recommendedExplode: number;
  cameraFocus: CameraFocus;
  tools: string[];
  torque?: string;
  instructions: string[];
  warning?: string;
}

export interface MaintenanceRoutine {
  id: 'quick_wash' | 'drivetrain_deep' | 'full_overhaul';
  name: string;
  subtitle: string;
  estimatedMinutes: number;
  frequency: string;
  steps: MaintenanceStep[];
}

export interface CameraPreset {
  id: 'drive_side' | 'brake_side' | 'drivetrain_close' | 'cockpit' | 'top_exploded';
  label: string;
  focus: CameraFocus;
}

export const SYSTEM_FILTERS: { id: BikeSystemId; label: string }[] = [
  { id: 'all', label: '全车 14 部件' },
  { id: 'drivetrain', label: '传动系统' },
  { id: 'brakes', label: '油压碟刹' },
  { id: 'fork_headset', label: '前叉碗组' },
  { id: 'wheels', label: '29寸轮组' },
  { id: 'frame_cockpit', label: '车架座舱' },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'drive_side',
    label: '右侧传动',
    focus: { position: [0.15, 0.92, 2.35], target: [0.0, 0.56, 0.0] },
  },
  {
    id: 'brake_side',
    label: '左侧碟刹',
    focus: { position: [-0.2, 0.92, -2.35], target: [0.0, 0.56, 0.0] },
  },
  {
    id: 'drivetrain_close',
    label: '传动特写',
    focus: { position: [-0.32, 0.45, 1.18], target: [-0.26, 0.34, 0.05] },
  },
  {
    id: 'cockpit',
    label: '前叉碗组',
    focus: { position: [0.85, 1.05, 1.25], target: [0.38, 0.78, 0.0] },
  },
  {
    id: 'top_exploded',
    label: '立体俯视',
    focus: { position: [1.35, 1.72, 1.95], target: [0.0, 0.55, 0.0] },
  },
];

export const BIG_NINE_80_PARTS: BikePartSpec[] = [
  {
    id: 'frame',
    orderIndex: 1,
    name: 'TFS III 铝合金车架',
    englishName: 'BIG.NINE TFS III Frame',
    modelSpec: 'MERIDA BIG.NINE TFS III 6061液压成型铝合金 · 平焊内走线 · 135x9mm快拆',
    system: 'frame_cockpit',
    systemLabel: '车架座舱',
    summary: '全车承力骨架，采用70°头管角与73°立管角的经典XC硬尾几何，标志性S弯下管与扁平上管，五通为73mm BSA螺纹规格，后刹内藏于后下叉内侧。',
    memoryCue: 'X-Taper锥形头管 + S弯液压下管 + 扁平上管 + 73mm BSA五通壳 + 内置后刹座 + 右后尾勾',
    torqueSpec: '尾勾螺丝 4–6 N·m · 水壶架螺丝 3–4 N·m',
    tools: ['4mm / 5mm 内六角扳手', '中性洗车液与软海绵', '超细纤维擦车布'],
    lubrication: '五通底部排水孔保持畅通，水壶架螺丝涂微量防卡剂',
    cleaningGuide: '使用低压清水与中性洗车液自上而下冲洗，切勿用高压水枪直冲头管碗组缝隙、五通中轴轴承和走线口。',
    warning: '后下叉驱动侧需检查护链贴是否完好；若拆洗尾勾，复装前必须确认尾勾无弯曲变形，否则Deore 12速精密变速极易跳档。',
    explodedStack: [
      'X-Taper 锥形头管 (Tapered Head Tube)',
      'S弯液压成型下管与扁平上管 (含双侧内走线堵头)',
      '34.9mm 外径立管 (适配 30.9mm 座管)',
      '73mm BSA 螺纹五通壳 (BB Shell)',
      '不对称后下叉 / 连续线条后上叉 + 内置PM碟刹座',
      '可替换铝合金后拨尾勾 (Derailleur Hanger)',
    ],
    disassemblySteps: [
      '拆洗全车时，先拆前后轮、链条与座管，将车架稳固夹持在修车架（或轻放软垫）上。',
      '检查上/下管两侧的内走线橡胶塞，用湿布擦净进出线口泥沙。',
      '用软毛刷清理五通底部出线导轨及后下叉内置碟刹座积泥。',
      '冲洗完毕后用干布彻底擦干，再上轻微车架保护蜡（严禁喷到刹车碟片）。',
    ],
    explodeVector: [0, 0.02, 0],
    cameraFocus: { position: [0.1, 0.9, 2.25], target: [0.0, 0.58, 0.0] },
  },
  {
    id: 'fork',
    orderIndex: 2,
    name: 'RockShox Judy TK 避震前叉',
    englishName: 'RockShox Judy TK Coil 100mm Fork',
    modelSpec: 'RockShox Judy TK Coil · 100mm行程 · 30mm亮铬银内管 · 46mm偏位 · TurnKey锁死',
    system: 'fork_headset',
    systemLabel: '前叉碗组',
    summary: 'XC硬尾核心减震单元，采用30mm亮铬镀层钢质内管，右侧顶盖带TurnKey锁死拨杆（平路爬坡可一键锁死），左侧为弹簧预压旋钮，配前掠式镁合金叉桥与9x100mm快拆叉脚。',
    memoryCue: '锥形舵管 → 锻造黑叉肩 → 30mm亮银铬内管 → 阶梯防尘圈+银簧 → 哑光黑外腿与前掠叉桥',
    torqueSpec: '底脚螺丝 6.8 N·m · 前刹PM夹器安装螺丝 6–8 N·m',
    tools: ['5mm 内六角扳手', '橡胶锤（基础保养脱外腿用）', '前叉专用避震硅油/Slickoleum润滑脂'],
    lubrication: '每次洗车后用无尘布擦净亮银内管与防尘圈，滴2滴前叉硅油压缩几下再擦去多余油渍。',
    cleaningGuide: '严禁高压水枪斜冲防尘圈！清洗亮铬内管只能用清水与柔软擦布，切勿使用WD-40或强溶剂去油剂接触橡胶防尘圈。',
    warning: '下压测试前叉前请确认右侧TurnKey锁死拨杆处于开启（Unlock）状态；若发现防尘圈裂纹或内管划痕应立即保养。',
    explodedStack: [
      '锥形舵管 (Tapered Steerer，内置梅花吊心)',
      '锻造铝合金叉肩 + 左弹簧预压盖 / 右TurnKey锁死拨杆',
      '30mm 亮铬镀层钢制内管 (Chrome Stanchions)',
      '阶梯式橡胶防尘圈 + 银色保持弹簧 + 海绵油环',
      '哑光黑镁合金外腿与前掠式叉桥 (Lower Legs & Arch)',
      '46mm前移快拆叉脚 + 一体焊接PM160碟刹座',
    ],
    disassemblySteps: [
      '先拆下前轮与前油压碟刹夹器（两颗5mm内六角螺丝），用扎带将夹器轻挂在车把避免拉扯油管。',
      '松开把立顶盖与把立侧边两颗锁紧螺丝，取下把立和碗组垫圈。',
      '单手托住叉肩，另一手轻拍舵管顶端，使前叉连同底档向下顺滑抽出头管。',
      '擦拭舵管与底档旧黄油，涂抹新防水润滑脂后按原顺序装回。',
    ],
    explodeVector: [0.22, -0.24, 0],
    cameraFocus: { position: [0.95, 0.85, 1.38], target: [0.44, 0.56, 0.0] },
  },
  {
    id: 'headset',
    orderIndex: 3,
    name: '碗组与把立组件',
    englishName: 'Headset & Stem Assembly',
    modelSpec: 'MERIDA M2345 半隐藏培林碗组 + MERIDA CC 铝合金把立 (31.8mm口径)',
    system: 'fork_headset',
    systemLabel: '前叉碗组',
    summary: '连接前叉舵管与车架头管的转向轴承系统。通过顶盖螺丝预压消除转向旷量，再由把立侧边螺丝锁死定位。',
    memoryCue: '记住安装铁律：先微调顶盖消旷量，再锁紧把立侧边双螺丝！',
    torqueSpec: '把立顶盖 1.5–2.5 N·m（仅消旷量） · 把立锁舵管 5–6 N·m · 把立面板4颗螺丝 5 N·m',
    tools: ['4mm / 5mm 内六角扳手', '扭力扳手', '防水轴承黄油（聚脲/钙基脂）'],
    lubrication: '上下培林轴承外壁、碗杯接触面与压环均匀涂抹防水黄油，阻隔雨水与汗液腐蚀。',
    cleaningGuide: '拆出培林后用干纸巾擦去表面黑泥与旧油，不可用脱脂剂浸泡密封培林（会冲走内部润滑脂）。',
    warning: '把立顶盖螺丝绝不可大力硬拧！它只负责拉紧梅花消除碗组间隙，拧过紧会导致转向发涩且损坏轴承。',
    explodedStack: [
      '把立顶盖与预压螺丝 (Top Cap & Bolt)',
      '把立 (Stem) 与把立面板4颗十字对角螺丝',
      '舵管高度调节垫圈 (Spacers)',
      '碗组防尘盖 + 开口压环 (Compression Ring)',
      '上密封培林轴承 (45°斜面朝内向下)',
      '车架头管上下压入碗杯 (Cups)',
      '下密封培林轴承 (45°斜面朝内向上) + 前叉底档 (Crown Race)',
    ],
    disassemblySteps: [
      '用5mm内六角拧下把立顶盖螺丝并取下顶盖。',
      '松开把立后方两颗锁舵管螺丝，向上取下把立与车把（注意别折弯油管）。',
      '按顺序拍照记录垫圈数量与上下培林方向，依次取出防尘盖、开口压环与上下轴承。',
      '擦净头管碗杯内部，重新涂抹防水黄油后复装：先预压顶盖至捏前刹前后推车无框量，对正车把后再交替锁紧把立双螺丝至5–6 N·m。',
    ],
    explodeVector: [0.16, 0.34, 0],
    cameraFocus: { position: [0.78, 1.15, 1.05], target: [0.36, 0.86, 0.0] },
  },
  {
    id: 'handlebar',
    orderIndex: 4,
    name: '车把、指拨与刹把组',
    englishName: 'Handlebar, Grips, Shifter & Levers',
    modelSpec: 'MERIDA CC 690mm 15mm抬升把 · Shimano Deore SL-M6100 12速右指拨 · BL-MT200 刹把',
    system: 'frame_cockpit',
    systemLabel: '车架座舱',
    summary: 'XC骑行操控中枢。大九80采用Deore 1x12单盘系统，仅右侧装有SL-M6100 12速双向释放指拨，左侧保持简洁，左右均为Shimano BL-MT200油压刹把与MERIDA EC把套。',
    memoryCue: '左把手：EC把套 + 前刹把(BL-MT200)；右把手：EC把套 + 后刹把 + Deore 12速指拨',
    torqueSpec: '把立面板4颗螺丝 5 N·m（X字对角锁紧） · 刹把/指拨夹环 4–5 N·m',
    tools: ['3mm / 4mm / 5mm 内六角扳手', '酒精湿巾（清洁把套）'],
    lubrication: '变速内线可在入线管口滴入1滴专用特氟龙线管油，切勿润滑把横与把立接触面！',
    cleaningGuide: '用中性肥皂水轻刷把套纹理去除手汗盐分，用湿布擦拭MT200刹把油缸外壳，避免液体渗入指拨机械窗。',
    warning: '安装把立4颗面板螺丝时，必须保持上下缝隙均匀，按左上→右下→右上→左下的X形顺序分次拧紧。',
    explodedStack: [
      'MERIDA EC 纹理橡胶把套与把堵',
      'Shimano BL-MT200 左(前)/右(后) 三指油压刹把',
      'Shimano Deore SL-M6100 右侧12速指拨',
      'MERIDA CC 31.8mm 中径 × 690mm 15mm抬升车把',
    ],
    disassemblySteps: [
      '如需彻底拆洗车把，先松开把立面板4颗4mm内六角螺丝（无需拆线管即可分离车把）。',
      '用3mm内六角松开锁死把套环，向外拔出把套并用中性洗洁精刷洗。',
      '检查刹把夹环与指拨角度（通常向下倾斜约35°–45°符合手腕自然伸直角度）。',
      '复装车把时对准车把中心刻度线，X形交叉拧紧面板4颗螺丝至5 N·m。',
    ],
    explodeVector: [0.34, 0.44, 0],
    cameraFocus: { position: [1.05, 1.24, 1.15], target: [0.38, 0.94, 0.0] },
  },
  {
    id: 'saddle_post',
    orderIndex: 5,
    name: '座垫、座管与管夹',
    englishName: 'Saddle, 30.9mm Seatpost & Clamp',
    modelSpec: 'MERIDA Comp CC 座垫 + 30.9mm 铝合金座管 + 34.9mm 管夹',
    system: 'frame_cockpit',
    systemLabel: '车架座舱',
    summary: '支撑骑行重心并微调座高与前后位置。泥水骑行时后轮甩泥极易沿座管夹开口渗入立管，引起踩踏“咔哒”异响。',
    memoryCue: '座垫 → 双轨夹头 → 30.9mm铝座管(记住最低插入线) → 管夹 → 立管',
    torqueSpec: '座管管夹 5–6 N·m · 座弓双螺丝夹头 7–9 N·m',
    tools: ['4mm / 5mm 内六角扳手', '记号笔或电工胶带（标记原座高）', '薄层防水黄油'],
    lubrication: '铝合金座管插入车架段薄涂一层防水黄油，可防电偶氧化卡死并彻底消除进沙异响。',
    cleaningGuide: '拔出座管，用干布卷在长木棍上伸入立管内部擦除泥沙，清洗座管外壁与管夹缝隙后重新薄涂黄油装回。',
    warning: '拔出座管前先用电工胶带贴在管夹上方标记原始高度；插入深度绝不能低于座管上的 MIN INSERT 最低安全线。',
    explodedStack: [
      'MERIDA Comp CC 人体工学座垫与钢轨',
      '座管顶部双螺丝夹头与上下弧形压块',
      '30.9mm 铝合金座管管身',
      '34.9mm 铝合金座管夹（开口建议与立管开口对齐或错开防泥）',
    ],
    disassemblySteps: [
      '先在座管与管夹交界处贴一小段胶带记录常用座高。',
      '松开座管夹快拆或5mm内六角螺丝，垂直拔出座管。',
      '擦干座管及车架立管内壁，检查座弓夹头两颗螺丝有无泥沙与松动。',
      '在座管插入段薄涂防水黄油，对准车架中轴线插回标记位置并锁紧管夹至5–6 N·m。',
    ],
    explodeVector: [-0.22, 0.44, 0],
    cameraFocus: { position: [-0.45, 1.16, 1.42], target: [-0.28, 0.86, 0.0] },
  },
  {
    id: 'front_wheel',
    orderIndex: 6,
    name: '29英寸前轮组',
    englishName: '29" Front Wheelset (Hub + Rim + Tire)',
    modelSpec: 'MERIDA CC 17mm双层车圈 · Shimano TX505 中锁花鼓 (100x9mm) · MERIDA K1080 29×2.2" 外胎',
    system: 'wheels',
    systemLabel: '29寸轮组',
    summary: '29寸大轮径赋予大九80优秀的越野通过性。配备32根3X交叉辐条与法嘴内胎，采用9mm快拆杆固定于前叉叉脚，左侧带中锁花键接口安装160mm碟片。',
    memoryCue: '29寸大圈 + 32根3X辐条 + 6点钟法嘴 + Shimano TX505花鼓（快拆两头弹簧小头朝内！）',
    torqueSpec: '快拆扳手压紧力度适中（压下约剩90°时开始吃力，掌心按实）',
    tools: ['无需工具拆轮（快拆）', '两根撬胎棒', '带气压表法嘴打气筒（建议26–35 PSI）'],
    lubrication: '花鼓滚珠每骑行1500–2000km拆开补充Shimano专用花鼓黄油；快拆杆微涂防锈油。',
    cleaningGuide: '用硬毛刷蘸肥皂水刷洗K1080外胎泥块与车圈边缘，严禁将高压水枪直冲花鼓两端防尘胶盖。',
    warning: '快拆杆两端锥形弹簧必须“小头朝向花鼓中心”，装反会导致轮组卡位偏斜、碟片蹭碟！',
    explodedStack: [
      'MERIDA K1080 29×2.2" 越野齿纹外胎 + 法嘴内胎 + 胎垫',
      'MERIDA CC 17mm 内宽铝合金双层车圈',
      '32根3X交叉黑色辐条与银色条帽',
      'Shimano TX505 100x9mm 前花鼓（左侧Centerlock花键）',
      '前轮快拆杆 + 两端小头朝内的锥形弹簧',
    ],
    disassemblySteps: [
      '扳开前叉左侧的快拆手柄，逆时针拧松右侧锁紧螺母约4–5圈（越过叉脚安全凸台）。',
      '轻轻向上提起车把，前轮即可垂直向下脱出前叉。',
      '前轮拆下后，立即在前油压卡钳来令片之间插入红色防抱死运输插片！',
      '复装时确保轮轴完全顶入叉脚底部，居中压紧快拆手柄（手柄方向朝上贴近叉腿防刮树枝）。',
    ],
    explodeVector: [0.44, -0.18, 0.14],
    cameraFocus: { position: [0.95, 0.56, 1.55], target: [0.56, 0.36, 0.0] },
  },
  {
    id: 'rear_wheel',
    orderIndex: 7,
    name: '29英寸后轮组与 Micro Spline 塔基',
    englishName: '29" Rear Wheelset & Micro Spline Freehub',
    modelSpec: 'MERIDA CC 29"车圈 · Shimano MT401 中锁花鼓 (135x9mm) · Micro Spline 12速塔基',
    system: 'wheels',
    systemLabel: '29寸轮组',
    summary: '驱动与承重核心轮组。右侧集成Shimano Micro Spline 12速专用细齿塔基承载10-51T银色飞轮，左侧为中锁碟片花键，通过135x9mm快拆固定。',
    memoryCue: '左中锁碟片 · 右Micro Spline 12速塔基 · 拆后轮前先把后拨稳链器拨到OFF并降至10T！',
    torqueSpec: '快拆压紧手感稳固无晃动 · 辐条张力均匀',
    tools: ['无需工具拆轮（快拆）', '两根撬胎棒', '带气压表法嘴打气筒（建议28–38 PSI）'],
    lubrication: 'Micro Spline 塔基外部擦净后只需极薄防锈油膜，切勿向塔基缝隙喷入脱脂剂或WD-40以免冲坏内部棘爪黄油。',
    cleaningGuide: '拆下后轮后单独清洗外胎与车圈；清洗飞轮时让轮子略向飞轮侧倾斜，避免污水倒灌入花鼓轴承与塔基。',
    warning: '拆后轮前务必做到两件事：① 右指拨降至最小10T飞轮；② 将Deore后拨 Shadow+ 稳链器开关拨至 OFF，否则后拨弹簧极紧难卸轮！',
    explodedStack: [
      'MERIDA K1080 29×2.2" 外胎 + 法嘴内胎 + 车圈',
      'Shimano MT401 后花鼓壳体（32孔）',
      '右侧 Micro Spline 12速专用塔基（支持10T最小飞）',
      '左侧 Centerlock 中锁花键（装后160mm碟片）',
      '135x9mm 后轮快拆杆 + 两端锥形弹簧',
    ],
    disassemblySteps: [
      '转动脚踏并将右侧指拨连续降档至第12档（最外侧10T小飞轮）。',
      '将后拨 Shadow+ 稳链器拨杆拨至 OFF 解除阻尼，再扳开左侧快拆手柄并松开螺母数圈。',
      '右手将Deore后拨向后拉直释放链条张力，左手抬起车架后三角，后轮向下顺滑脱离。',
      '复装时将10T最小飞轮塞入上下链条之间，落稳135mm勾爪压紧快拆，最后记得把Shadow+稳链器拨回 ON！',
    ],
    explodeVector: [-0.46, -0.18, 0.16],
    cameraFocus: { position: [-0.95, 0.56, 1.55], target: [-0.56, 0.36, 0.0] },
  },
  {
    id: 'front_brake',
    orderIndex: 8,
    name: '前油压碟刹与160mm碟片',
    englishName: 'Front Hydraulic Disc Brake (BR-MT200 + RT10)',
    modelSpec: 'Shimano BR-MT200 双活塞油压夹器（矿物油）· Shimano RT10 160mm 中锁碟片',
    system: 'brakes',
    systemLabel: '油压碟刹',
    summary: '山地车70%以上的制动力来自前刹。采用Shimano矿物油系统与树脂来令片，RT10碟片通过中锁锁紧环固定在花鼓左侧。',
    memoryCue: '刹车绝对禁忌：手油、链条油、洗洁精绝不可沾到碟片和来令片！',
    torqueSpec: '夹器固定螺丝 6–8 N·m · 中锁碟片锁紧环 40 N·m',
    tools: ['5mm 内六角扳手', '尖嘴钳（拆来令片开口销）', '中锁套筒 TL-LR15（拆RT10碟片）', '99%异丙醇酒精或碟刹专用清洗剂'],
    lubrication: '全套刹车严禁任何润滑油！仅在夹器活塞外露一圈极脏时用棉签蘸一滴Shimano矿物油润洗后擦干。',
    cleaningGuide: '只用碟刹专用清洁剂或99%异丙醇+无尘纸擦拭RT10碟片表面。若来令片厚度低于0.5mm必须更换（型号 B05S-RX 树脂片）。',
    warning: '拆下前轮后绝对不要捏左手前刹把！否则双活塞推出抱死，需要拆来令片并用塑料撬胎棒小心推回活塞。',
    explodedStack: [
      'Shimano BR-MT200 双活塞油压夹器本体',
      '2颗 M6×18 夹器固定螺丝（PM直装于前叉）',
      'B05S-RX 树脂来令片 ×2 + 撑开弹簧片 + 开口销',
      'Shimano RT10 160mm 中锁不锈钢碟片（仅限树脂来令片）',
      'Centerlock 中锁内齿锁紧环（40 N·m）',
    ],
    disassemblySteps: [
      '拆前轮后若需检查来令片：用尖嘴钳掰直开口销末端并抽出，从夹器下方推出两片来令片与簧片。',
      '检查来令片摩擦层厚度（剩余>1mm可继续用），若表面镜面打滑可用细砂纸轻磨并酒精擦净。',
      '拆洗RT10碟片需使用与飞轮相同的12齿中锁套筒逆时针拧松锁紧环。',
      '复装校蹭碟：微松两颗5mm夹器螺丝 → 捏紧前刹不放 → 交替拧紧两颗螺丝至6–8 N·m → 松手空转检查。',
    ],
    explodeVector: [0.48, -0.14, -0.34],
    cameraFocus: { position: [0.75, 0.44, -1.25], target: [0.54, 0.36, -0.12] },
  },
  {
    id: 'rear_brake',
    orderIndex: 9,
    name: '后油压碟刹与160mm碟片',
    englishName: 'Rear Hydraulic Disc Brake (BR-MT200 + RT10)',
    modelSpec: 'Shimano BR-MT200 后油压夹器 · Shimano RT10 160mm 中锁碟片 · 内走油管',
    system: 'brakes',
    systemLabel: '油压碟刹',
    summary: '隐藏于车架后三角左侧，负责稳定车身姿态与弯道控速。与前刹共用同款 B05S-RX 树脂来令片与 RT10 160mm 中锁碟片。',
    memoryCue: '给链条滴油时，用废纸板挡住后轮左侧碟片，防止喷溅污染后刹产生刺耳尖叫！',
    torqueSpec: '夹器固定螺丝 6–8 N·m · 中锁碟片锁紧环 40 N·m',
    tools: ['5mm 内六角扳手', '尖嘴钳', '中锁套筒 TL-LR15', '异丙醇酒精与无尘纸'],
    lubrication: '严禁任何油污接触碟片与来令片。洗车喷链条清洗剂时务必避开后轮左侧。',
    cleaningGuide: '后刹离链条较近最易被飞溅油雾污染，每次深度洗链后顺手用异丙醇擦拭一遍后碟片可避免刹车尖叫与制动力衰减。',
    warning: '拆后轮清洗飞轮时，务必给后夹器插上防抱死块，切勿误触右手后刹把。',
    explodedStack: [
      'Shimano BR-MT200 后油压夹器 + 车架后下叉转接座',
      'B05S-RX 树脂来令片 ×2 + 弹簧片 + 开口销',
      'Shimano RT10 160mm 后中锁碟片',
      'Centerlock 中锁锁紧环（40 N·m）',
    ],
    disassemblySteps: [
      '拆下后轮，插入来令片防抱死块以防误捏右刹把。',
      '用尖嘴钳拔出开口销取出后刹来令片，检查偏磨与厚度，清理夹器内部刹车粉尘。',
      '用蘸满异丙醇的无尘纸正反面擦拭后轮RT10碟片摩擦面。',
      '装回后轮后，如出现沙沙蹭碟声，松开后夹器两颗5mm螺丝，捏紧后刹同时锁紧螺丝完成居中校准。',
    ],
    explodeVector: [-0.48, -0.14, -0.36],
    cameraFocus: { position: [-0.78, 0.44, -1.25], target: [-0.54, 0.36, -0.12] },
  },
  {
    id: 'bottom_bracket',
    orderIndex: 10,
    name: 'BSA 73mm 外置中空培林中轴',
    englishName: 'Shimano BSA 73mm External Bottom Bracket',
    modelSpec: 'Shimano BB-MT501 / SM-BB52 · BSA 73mm 英规外置螺纹 · 适配24mm Hollowtech II轴心',
    system: 'drivetrain',
    systemLabel: '传动系统',
    summary: '旋入车架73mm五通两侧的Shimano外置培林碗杯与中间防水塑料套筒，支撑Deore 24mm中空一体轴芯，踩踏刚性远胜方孔中轴。',
    memoryCue: '拆中轴口诀：两边都是“向前轮方向拧松，向后轮方向拧紧”！(左正牙，右反牙，73mm五通右侧加1片2.5mm垫圈)',
    torqueSpec: 'BSA 外置中轴碗杯 35–50 N·m',
    tools: ['Shimano 16齿外置中轴扳手 (TL-FC32 / BBT-9)', '防水轴承黄油', '无尘布'],
    lubrication: '五通内螺纹、中轴碗杯螺纹及内部轴承防尘盖接触面均匀涂抹防水黄油，阻隔泥水渗入。',
    cleaningGuide: '拆下牙盘后用干布擦拭左右碗杯黑色防尘盖与24mm内孔旧油，用手转动内圈检查是否顺滑；若出现明显卡顿砂砾感可直接更换整套外置碗杯。',
    warning: '切记螺纹方向！右侧（驱动侧）是反牙（顺时针拧松），左侧是正牙（逆时针拧松），合起来记“朝车头方向拧松”永不拧错！',
    explodedStack: [
      '左侧外置培林碗杯 L（正牙：逆时针拧松）',
      '中置防水塑料隔尘套筒（含两端O型密封圈）',
      '车架 73mm BSA 五通螺纹壳',
      '右侧驱动侧外置培林碗杯 R + 2.5mm垫圈（反牙：顺时针拧松）',
    ],
    disassemblySteps: [
      '先拆下 Shimano Deore FC-M6100 左右曲柄（无需拉马，仅需5mm内六角与梅花预压扳手）。',
      '将16齿外置中轴扳手卡紧左侧碗杯，向车头方向（逆时针）拧出左碗与中置塑料套筒。',
      '再用中轴扳手卡紧右侧碗杯，同样向车头方向（顺时针，反牙）拧出右碗。',
      '擦净五通内螺纹涂满防水黄油，装回垫圈与左右碗杯并锁紧至35–50 N·m。',
    ],
    explodeVector: [0, -0.32, -0.22],
    cameraFocus: { position: [0.05, 0.38, 1.05], target: [-0.04, 0.31, 0.0] },
  },
  {
    id: 'crankset',
    orderIndex: 11,
    name: 'Deore FC-M6100 30T 牙盘与脚踏',
    englishName: 'Shimano Deore FC-M6100 30T Crankset & VP Pedals',
    modelSpec: 'Shimano Deore FC-M6100-1 · 30T直装正负齿 · 175mm中空一体曲柄 · VP VPE-891平台脚踏',
    system: 'drivetrain',
    systemLabel: '传动系统',
    summary: 'Hollowtech II 中空一体24mm轴芯牙盘，右曲柄印有灰色DEORE字样并搭配30T防掉链正负齿单盘，左曲柄采用双M6夹紧螺丝+梅花预压盖设计，居家拆装极轻松！',
    memoryCue: '左曲柄拆装铁律：松双侧5mm螺丝 → 挑起防脱片 → 拧下梅花预压盖 → 拔出左曲柄与右盘轴！脚踏均朝后轮拧松！',
    torqueSpec: '左曲柄双夹紧螺丝 12–14 N·m（交替锁紧） · 梅花预压盖 0.7–1.5 N·m · 脚踏 35–40 N·m',
    tools: ['5mm 内六角扳手', 'Shimano 梅花预压盖工具 (TL-FC16)', '15mm 脚踏扳手', '橡胶锤'],
    lubrication: '24mm中空钢轴表面与脚踏螺纹务必薄涂防水黄油（防止异响与咬死）；左曲柄花键槽内保持干净。',
    cleaningGuide: '使用硬毛刷与环保脱脂剂刷洗30T正负齿槽与四爪盘爪缝隙中的黑油泥，清水冲净并擦干。',
    warning: '装回左曲柄时必须先轻拧塑料梅花预压盖（仅0.7–1.5 N·m消除轴向旷量），按下安全防脱卡扣，最后再交替拧紧两颗5mm螺丝至12–14 N·m！',
    explodedStack: [
      'VP VPE-891 铝合金平台脚踏（带琥珀反光片 · 左反牙/右正牙）',
      '右侧 Deore FC-M6100 175mm 曲柄 + 24mm 中空一体钢轴',
      '四爪不对称盘爪 + 30T 黑色正负齿单盘片',
      '左侧 Deore 曲柄 + 2颗交替 M6 夹紧螺丝 + 安全防脱片 + 梅花预压盖',
    ],
    disassemblySteps: [
      '拆脚踏：把15mm扳手卡在曲柄上方，左右两侧均朝车尾（后轮）方向用力松开。',
      '拆左曲柄：用5mm内六角交替拧松左曲柄根部两颗M6螺丝，用小工具挑起缝隙内的塑料防脱插片。',
      '用TL-FC16梅花工具逆时针拧下塑料预压盖，拔出左曲柄，再用橡胶锤轻敲左端轴芯即可从右侧抽出整个右曲柄与30T牙盘。',
      '擦净24mm钢轴与碗杯端面重新涂油装回，按“先预压盖→按防脱片→交替锁紧12–14 N·m”复装。',
    ],
    explodeVector: [0.04, -0.14, 0.38],
    cameraFocus: { position: [0.18, 0.42, 1.18], target: [-0.04, 0.31, 0.08] },
  },
  {
    id: 'cassette',
    orderIndex: 12,
    name: 'Deore 10-51T 12速银色飞轮',
    englishName: 'Shimano Deore CS-M6100 12-Speed Cassette (10-51T)',
    modelSpec: 'Shimano Deore CS-M6100-12 · 全银色 10-51T 超宽齿比 · HYPERGLIDE+ · Micro Spline',
    system: 'drivetrain',
    systemLabel: '传动系统',
    summary: '全银色12片渐进式大跨度飞轮（10-12-14-16-18-21-24-28-33-39-45-51T），高达510%变速范围配合HYPERGLIDE+齿形，高负载爬坡下依然能丝滑升降档。',
    memoryCue: '拆12速飞轮两件套：左手链条鞭拉住大飞轮防反转 + 右手飞轮套筒逆时针拧开Micro Spline锁紧盖！',
    torqueSpec: '12速飞轮锁紧盖 (Lockring) 40 N·m',
    tools: ['Shimano 飞轮锁紧套筒 (TL-LR15)', '12速飞轮链条鞭 (Chain Whip)', '活动扳手', '硬毛飞轮刷 + 脱脂剂'],
    lubrication: '飞轮片表面绝不需要涂油！润滑来自链条内部油膜，表面涂油反而会疯狂粘灰成泥垢。',
    cleaningGuide: '深度保养时拆下整组10-51T飞轮，泡入温水+中性脱脂剂刷洗每一片齿缝与大飞轮镂空窗口，晾干后按顺序装回。',
    warning: '复装时注意Micro Spline塔基有一条独特的宽花键槽，所有飞轮片与垫片必须对准宽槽滑入；最小10T飞轮内嵌止推台阶，务必卡正再锁紧至40 N·m。',
    explodedStack: [
      'Micro Spline 12速飞轮锁紧盖 (Lockring · 40 N·m)',
      '10T / 12T / 14T / 16T 独立小飞轮片与树脂垫片',
      '中段飞轮片 (18T–33T)',
      '镂空一体盘架大飞轮组 (39T–45T–51T 全银色)',
    ],
    disassemblySteps: [
      '拆下后轮，立放于工作台或地面，飞轮面朝向自己。',
      '用链条鞭顺时针缠紧中大飞轮片（防止Micro Spline棘轮空转）。',
      '将TL-LR15套筒插入中心锁紧盖，用扳手逆时针用力拧松并取下锁紧盖。',
      '按顺序取下所有12片飞轮（用扎带按顺序串好防乱序），彻底除油洗净晾干后对准宽槽装回并锁紧至40 N·m。',
    ],
    explodeVector: [-0.52, -0.06, 0.36],
    cameraFocus: { position: [-0.52, 0.42, 1.05], target: [-0.56, 0.36, 0.08] },
  },
  {
    id: 'rear_derailleur',
    orderIndex: 13,
    name: 'Deore RD-M6100 Shadow+ 后拨',
    englishName: 'Shimano Deore RD-M6100 SGS Shadow+ Rear Derailleur',
    modelSpec: 'Shimano Deore RD-M6100 SGS (12速长腿) · Shadow+ 稳链器离合 · 双13T大导轮',
    system: 'drivetrain',
    systemLabel: '传动系统',
    summary: '精准引导链条跨越10-51T十二片飞轮。内置Shadow+摩擦阻尼稳链器（骑行开ON防颠簸甩链，拆轮洗车关OFF），配备上下两颗13T大导轮减少链条弯折阻力。',
    memoryCue: '记住Shadow+拨杆：越野骑行拨ON稳链，拆后轮/穿链拨OFF！导轮背面带51T B张力对准刻度线！',
    torqueSpec: '后拨B轴安装螺丝 8–10 N·m · 压线螺丝 6–7 N·m · 13T导轮螺丝 2.5–5 N·m',
    tools: ['5mm / 3mm 内六角扳手', '2mm内六角（调H/L/B螺丝）', '废旧塑料片（刮13T导轮油泥）'],
    lubrication: '13T导轮衬套清洗后涂抹微量轻质黄油；后拨平行四边形转轴点滴微量润滑油并擦去浮油（切勿往Shadow+离合内部喷WD-40）。',
    cleaningGuide: '倒踩曲柄时用塑料片贴住上下两颗13T导轮侧壁轻松刮净黑油泥，再用蘸脱脂剂的刷子刷净SGS长腿内侧与导轮齿。',
    warning: '拆洗13T导轮时切勿装反：上导轮标有 G-PULLEY，下张力轮标有 T-PULLEY 且有旋转箭头方向！调整B张力时挂入51T最大飞，使飞轮齿尖与内腿51T标线齐平。',
    explodedStack: [
      'B轴安装螺丝（拧入尾勾 · 8–10 N·m）与直装连杆',
      'Shadow+ 平行四边形主体 + 稳链器阻尼拨杆 (ON/OFF)',
      'H / L 限位螺丝 + 51T B张力调节螺丝',
      'SGS 超长内外导腿摆臂（带中置防跳链挡片）',
      '上下双 13T 大导轮 (Guide & Tension Pulleys)',
    ],
    disassemblySteps: [
      '将Shadow+稳链器拨至OFF释放张力；日常清洗无需拆线，直接用3mm内六角卸下两颗13T导轮彻底洗净轴套。',
      '若全车大保养卸下后拨：先拆链条、松压线螺丝抽线，再用5mm内六角从尾勾拆下后拨主体。',
      '刷净平行四边形关节泥沙晾干后点滴润滑油；定期检查尾勾是否垂直。',
      '复装后挂入51T最大飞轮，从内侧核对内腿上的 51T 刻度线是否对准飞轮齿尖，最后拨回 Shadow+ ON。',
    ],
    explodeVector: [-0.62, -0.34, 0.34],
    cameraFocus: { position: [-0.52, 0.28, 0.98], target: [-0.58, 0.22, 0.12] },
  },
  {
    id: 'chain',
    orderIndex: 14,
    name: 'Shimano CN-M6100 12速链条',
    englishName: 'Shimano Deore CN-M6100 12-Speed Chain',
    modelSpec: 'Shimano CN-M6100 12速专用链条 · HYPERGLIDE+加长内链板 · QUICK-LINK快拆魔术扣',
    system: 'drivetrain',
    systemLabel: '传动系统',
    summary: '承受全部踩踏拉力的12速精密易损件，带有方向性（印字面朝向外侧）与原厂QUICK-LINK快拆魔术扣，方便拆下摇瓶深度除泥。',
    memoryCue: '12速链条三要点：①印字面朝外 ②魔术扣箭头顺链条前进方向 ③0.5%磨损即换链保护10-51T飞轮！',
    torqueSpec: '穿链务必避开SGS导腿中置防跳链挡片；0.5%伸长即更换',
    tools: ['链条魔术扣钳', '12速链条量尺（0.5%必换）', '宽口塑料瓶 + 链条脱脂剂', '干性/湿性专用链条油'],
    lubrication: '干爽晴天选干性蜡油（不粘灰），雨季泥地选湿性油。只在链条内侧滚子每节滴1滴，转20圈后务必用干布把外壁擦至几乎无油感！',
    cleaningGuide: '关闭Shadow+后用魔术扣钳拆下链条放入宽口瓶，加环保脱脂剂摇晃2分钟，清水漂洗两遍并彻底吹干水分后立刻上油防锈。',
    warning: '12速链条比9速更窄更精密！伸长达到 0.5% 就必须更换新链条，拖到0.75%会直接磨废整组10-51T飞轮；且切记避开后拨导腿中置金属挡片！',
    explodedStack: [
      'Shimano SM-CN910-12 QUICK-LINK 快拆魔术扣（有方向箭头）',
      '带印字方向性的外链板 (Outer Plates，印字朝外)',
      'HYPERGLIDE+ 加长倒角内链板与滚子 (Inner Plates & Rollers)',
    ],
    disassemblySteps: [
      '将后拨降至10T最小飞轮并将 Shadow+ 拨至 OFF 降低张力，转动曲柄找到 QUICK-LINK 魔术扣。',
      '用魔术扣钳向中间一捏解锁拆下整条12速链条。',
      '放入宽口瓶加脱脂剂充分摇洗，清水漂净后立刻用吹风机吹干滚子内部水分。',
      '装回链条（印字面朝向车身外侧）：绕过30T正负齿 → 飞轮 → 上13T导轮 → 避开中置挡片 → 下13T导轮，合上魔术扣踩踏卡死并拨回 Shadow+ ON。',
    ],
    explodeVector: [-0.28, -0.26, 0.52],
    cameraFocus: { position: [-0.22, 0.34, 1.15], target: [-0.30, 0.28, 0.14] },
  },
];

export const MAINTENANCE_ROUTINES: MaintenanceRoutine[] = [
  {
    id: 'quick_wash',
    name: '骑后快洗与链条基础保养',
    subtitle: '适合土路/雨后骑行完成，20分钟保持大九80顺滑静音',
    estimatedMinutes: 20,
    frequency: '每次泥水骑行后 / 每 150 km',
    steps: [
      {
        id: 'qw_1',
        title: '全车低压预冲洗与刹车保护',
        durationMin: 4,
        focusParts: ['frame', 'front_brake', 'rear_brake'],
        recommendedExplode: 0.08,
        cameraFocus: { position: [0.2, 0.92, 2.3], target: [0.0, 0.56, 0.0] },
        tools: ['低压喷壶/水管', '中性洗车液', '柔软海绵'],
        instructions: [
          '使用花洒状低压清水自上而下打湿整车，软化泥块（严禁高压水柱直冲花鼓、中轴、碗组与前叉防尘圈）。',
          '用中性洗车液配软海绵擦洗车架前三角、后三角及轮圈外胎。',
        ],
        warning: '切勿让含蜡洗车液或脱脂剂沾染前后 Shimano RT10 碟片与 MT200 夹器。',
      },
      {
        id: 'qw_2',
        title: '传动系统表面刷洗（12速链条/飞轮/导轮）',
        durationMin: 6,
        focusParts: ['chain', 'cassette', 'rear_derailleur', 'crankset'],
        recommendedExplode: 0.38,
        cameraFocus: { position: [-0.26, 0.42, 1.25], target: [-0.28, 0.32, 0.08] },
        tools: ['硬毛刷', '环保链条脱脂剂', '废旧塑料片'],
        instructions: [
          '先用塑料片贴住 Deore 后拨上下两颗 13T 导轮侧壁，反踩曲柄刮除积攒的厚油泥。',
          '在刷子上喷涂脱脂剂（不要直接对着车轮狂喷以防飘到后碟片），反踩曲柄依次刷净 12 速链条、30T 牙盘与 10-51T 全银飞轮。',
          '用清水冲净传动泡沫，注意让车略微向右倾斜使污水远离后碟片。',
        ],
      },
      {
        id: 'qw_3',
        title: '擦干整车与前叉镀铬内管护理',
        durationMin: 4,
        focusParts: ['fork', 'frame'],
        recommendedExplode: 0.2,
        cameraFocus: { position: [0.85, 0.85, 1.38], target: [0.42, 0.58, 0.0] },
        tools: ['超细纤维干毛巾', '前叉专用硅油', '纸巾'],
        instructions: [
          '用干毛巾擦干金属蓝车架与链条表面水分，尤其注意擦净五通底孔与螺丝头积水。',
          '用干净纸巾细擦 RockShox Judy TK 30mm 银色镀铬内管与防尘圈边缘泥沙，滴1–2滴前叉硅油按压车把压缩3次后擦去带出的灰环。',
        ],
      },
      {
        id: 'qw_4',
        title: '12速链条精准滴油与擦除浮油',
        durationMin: 4,
        focusParts: ['chain', 'crankset'],
        recommendedExplode: 0.35,
        cameraFocus: { position: [-0.18, 0.36, 1.15], target: [-0.25, 0.28, 0.14] },
        tools: ['干性/湿性专用链条油', '干净棉布'],
        instructions: [
          '确认 CN-M6100 链条已完全干燥，将油嘴对准链条下段内侧滚子，慢速倒踩曲柄逐节各滴1滴。',
          '来回变速覆盖 1–12 档让油液渗入窄滚子内部，静置3分钟。',
          '用干布紧握链条快速倒踩20圈，把外链板多余浮油全部擦干，这是 12 速传动不粘灰的关键！',
        ],
      },
      {
        id: 'qw_5',
        title: '异丙醇擦拭碟片与胎压复检',
        durationMin: 2,
        focusParts: ['front_brake', 'rear_brake', 'front_wheel', 'rear_wheel'],
        recommendedExplode: 0.25,
        cameraFocus: { position: [-0.2, 0.85, -2.2], target: [0.0, 0.45, 0.0] },
        tools: ['99%异丙醇酒精', '无尘纸', '法嘴带气压表打气筒'],
        instructions: [
          '用蘸有异丙醇的无尘纸擦净前后 RT10 160mm 碟片表面，轻捏 MT200 刹把手感扎实无异响。',
          '检查 K1080 29×2.2" 外胎气压（可在顶部「车况日志」按体重与路况精准换算前后 PSI）。',
        ],
      },
    ],
  },
  {
    id: 'drivetrain_deep',
    name: '传动系统深度拆洗 (Deore 1x12)',
    subtitle: '拨开稳链器拆链、卸后轮拆 10-51T 飞轮、洗 13T 导轮与 30T 牙盘，告别黑泥与跳齿',
    estimatedMinutes: 45,
    frequency: '每 500–800 km 或重度泥战后',
    steps: [
      {
        id: 'dd_1',
        title: '降档至10T、关闭稳链器并拆下12速链条',
        durationMin: 5,
        focusParts: ['chain', 'rear_derailleur'],
        recommendedExplode: 0.55,
        cameraFocus: { position: [-0.32, 0.34, 1.15], target: [-0.34, 0.28, 0.12] },
        tools: ['12速魔术扣钳', '链条磨损量尺'],
        instructions: [
          '将右指拨降到第12档（最小10T飞轮），并将 RD-M6100 后拨上的 Shadow+ 稳链器拨杆拨至 OFF 释放导腿张力。',
          '先用链条量尺测量 CN-M6100 链条拉伸度（12速超过 0.5% 即建议换新，避免磨坏 10-51T 飞轮）。',
          '找到 SM-CN910-12 魔术扣，用魔术扣钳解锁并取下整条 12 速链条。',
        ],
      },
      {
        id: 'dd_2',
        title: '拆下29寸后轮并插入刹车防抱死块',
        durationMin: 4,
        focusParts: ['rear_wheel', 'rear_brake'],
        recommendedExplode: 0.65,
        cameraFocus: { position: [-0.88, 0.48, 1.48], target: [-0.56, 0.36, 0.0] },
        tools: ['MT200 红色防抱死运输块'],
        instructions: [
          '确认稳链器已处于 OFF，扳开后轮左侧 135mm 快拆手柄，轻拉后拨将后轮垂直向下取下。',
          '立即将防抱死块插入车架后油压夹器内，防止保养途中误捏右刹把导致活塞顶出。',
        ],
        warning: '记住后轮快拆两端锥形弹簧方向（小头朝内对准轮轴），避免掉落遗失。',
      },
      {
        id: 'dd_3',
        title: '链条鞭+套筒拆洗 10-51T 飞轮',
        durationMin: 12,
        focusParts: ['cassette', 'rear_wheel'],
        recommendedExplode: 0.85,
        cameraFocus: { position: [-0.54, 0.42, 1.05], target: [-0.58, 0.36, 0.15] },
        tools: ['Shimano 12齿飞轮套筒', '链条鞭', '大号活动扳手', '硬毛刷 + 脱脂剂'],
        torque: '复装锁紧盖 40 N·m',
        instructions: [
          '左手用链条鞭卡紧中大飞轮防反转，右手套筒逆时针拧下 10T 端飞轮锁紧盖。',
          '依次抽出各片散片飞轮与大飞轮蛛网架（按原顺序摆放），用脱脂剂与硬毛刷彻底洗净每道齿槽并擦干。',
          '擦拭 Micro Spline 花键塔基表面旧油污（切勿将脱脂剂直接喷进塔基轴承缝隙）。',
          '对准 Micro Spline 定位花键依次装回所有飞轮片，锁紧盖顺时针拧紧至 40 N·m。',
        ],
      },
      {
        id: 'dd_4',
        title: '摇瓶深洗 12 速链条与魔术扣',
        durationMin: 8,
        focusParts: ['chain'],
        recommendedExplode: 0.75,
        cameraFocus: { position: [-0.22, 0.34, 1.08], target: [-0.28, 0.26, 0.2] },
        tools: ['宽口塑料瓶', '环保链条脱脂剂', '吹风机/干布'],
        instructions: [
          '将拆下的 CN-M6100 链条与魔术扣放入宽口塑料瓶，倒入适量链条清洗剂剧烈摇晃2分钟。',
          '倒出黑液（按废油/污水环保处理），加入温清水再次摇洗至水清澈。',
          '捞出链条用干布擦拭并用吹风机彻底吹干滚子内部水分，防止静置生锈。',
        ],
      },
      {
        id: 'dd_5',
        title: '拆洗 Deore 后拨 13T 导轮与 30T 牙盘',
        durationMin: 10,
        focusParts: ['rear_derailleur', 'crankset'],
        recommendedExplode: 0.7,
        cameraFocus: { position: [-0.22, 0.35, 1.25], target: [-0.32, 0.28, 0.12] },
        tools: ['3mm 内六角扳手', '刷子', '轻质防水黄油'],
        torque: '导轮螺丝 2.5–3 N·m',
        instructions: [
          '用 3mm 内六角拆下 RD-M6100 后拨上下两颗 13T 大导轮，记好上下位置（上导轮为 Guide，下导轮为 Tension 带旋转箭头）。',
          '彻底洗净导轮齿面、金属衬套与防尘盖，在衬套涂抹微量黄油后原位装回并锁紧至 2.5–3 N·m。',
          '用硬毛刷蘸脱脂剂彻底刷洗 Deore 30T 正负齿牙盘与左右曲柄臂并冲净擦干。',
        ],
      },
      {
        id: 'dd_6',
        title: '装回后轮、方向性穿链并开启稳链器',
        durationMin: 6,
        focusParts: ['chain', 'rear_derailleur', 'cassette', 'rear_wheel'],
        recommendedExplode: 0.0,
        cameraFocus: { position: [-0.2, 0.45, 1.45], target: [-0.28, 0.34, 0.05] },
        tools: ['12速魔术扣钳', '链条油', '干布'],
        instructions: [
          '取下后刹防抱死块，装回 29 寸后轮并压紧快拆。',
          '确认 12 速链条印字面朝外，穿过 30T 牙盘、飞轮与上下 13T 导轮（务必避开导腿中间小挡片！），合上魔术扣并轻踩卡死。',
          '将后拨 Shadow+ 稳链器拨回 ON，在链条内侧逐节滴油后擦干浮油，逐档测试 1–12 速升降档是否顺畅。',
        ],
        warning: '切记开启 Shadow+ 稳链器至 ON，并确认链条没有跨过导腿的金属防跳链挡片！',
      },
    ],
  },
  {
    id: 'full_overhaul',
    name: '全车大保养拆解与复装流程',
    subtitle: '含前叉碗组、BSA中轴牙盘、座管与前后油压碟刹检查，全面掌握大九80构造',
    estimatedMinutes: 90,
    frequency: '每 1500–2500 km / 换季年度保养',
    steps: [
      {
        id: 'fo_1',
        title: '标记高度并拆下座管与前后轮组',
        durationMin: 10,
        focusParts: ['saddle_post', 'front_wheel', 'rear_wheel'],
        recommendedExplode: 0.45,
        cameraFocus: { position: [0.15, 0.92, 2.38], target: [0.0, 0.56, 0.0] },
        tools: ['电工胶带', '5mm内六角', '前后刹车防抱死块×2'],
        torque: '复装座管夹 5–6 N·m',
        instructions: [
          '先用电工胶带在座管标记原始高度，松开管夹抽出座管，清理立管内部泥沙。',
          '先降档至10T并将Shadow+拨至OFF，再先后拆下前后快拆轮组，并立即给前后 MT200 夹器插上防抱死块。',
        ],
      },
      {
        id: 'fo_2',
        title: '拆除12速链条、脚踏与Deore中空一体牙盘',
        durationMin: 12,
        focusParts: ['chain', 'crankset'],
        recommendedExplode: 0.65,
        cameraFocus: { position: [0.18, 0.42, 1.22], target: [-0.04, 0.31, 0.08] },
        tools: ['魔术扣钳', '15mm脚踏扳手', '5mm内六角', 'TL-FC16梅花预压扳手'],
        torque: '左曲柄双螺丝 12–14 N·m · 脚踏 35–40 N·m',
        instructions: [
          '用魔术扣钳取下 CN-M6100 12速链条。',
          '扳手位于曲柄上方，左右脚踏均朝后轮方向发力拧下。',
          '用5mm内六角松开左曲柄双夹紧螺丝、挑起防脱片、拧下梅花预压盖取下左曲柄，再从右侧抽出30T右牙盘与24mm中空轴。',
        ],
      },
      {
        id: 'fo_3',
        title: '拆卸并检查 BSA 73mm 外置培林中轴',
        durationMin: 12,
        focusParts: ['bottom_bracket', 'frame'],
        recommendedExplode: 0.85,
        cameraFocus: { position: [0.05, 0.38, 1.05], target: [-0.04, 0.31, 0.0] },
        tools: ['16齿外置中轴扳手 TL-FC32', '防水黄油'],
        torque: '外置中轴碗杯 35–50 N·m',
        instructions: [
          '牢记口诀“左右皆向车头方向拧松”：先逆时针拆左侧碗杯与防水塑料套筒，再顺时针（反牙）拆出右侧碗杯。',
          '用手转动左右碗杯培林内圈，确认顺滑无松旷/砂砾卡顿（如有异响直接更换整套外置中轴）。',
          '彻底擦净车架73mm五通内螺纹及底部导轨，涂足防水黄油后先装右侧（含2.5mm垫圈）再装左侧并锁紧至 35–50 N·m。',
        ],
      },
      {
        id: 'fo_4',
        title: '拆解把立、碗组与抽出 Judy TK 前叉',
        durationMin: 15,
        focusParts: ['handlebar', 'headset', 'fork'],
        recommendedExplode: 0.9,
        cameraFocus: { position: [0.92, 0.98, 1.48], target: [0.38, 0.72, 0.0] },
        tools: ['4mm / 5mm 内六角扳手', '扭力扳手', '防水轴承黄油'],
        torque: '把立顶盖 1.5–2.5 N·m · 把立侧螺丝 5–6 N·m',
        instructions: [
          '拧下前刹夹器两颗5mm螺丝并轻挂一旁；依次拆下把立顶盖、松开把立双螺丝，取下把立、3片5mm垫圈与碗组防尘盖。',
          '托住前叉向下缓缓抽出，拍照记录上下培林与压环顺序。',
          '擦净头管碗杯与前叉底档旧油，厚涂防水黄油后按原顺序装回；拧顶盖消除转向间隙后，对正车把锁紧把立双螺丝至 5–6 N·m。',
        ],
        warning: '绝不先锁紧把立侧螺丝再拧顶盖，否则顶盖无法产生预压！',
      },
      {
        id: 'fo_5',
        title: '检查前后 MT200 来令片与 RT10 中锁碟片',
        durationMin: 10,
        focusParts: ['front_brake', 'rear_brake'],
        recommendedExplode: 0.78,
        cameraFocus: { position: [-0.15, 0.56, -1.95], target: [0.0, 0.36, -0.1] },
        tools: ['尖嘴钳', '中锁套筒 TL-LR15', '99%异丙醇'],
        torque: '中锁碟片锁紧环 40 N·m · 夹器螺丝 6–8 N·m',
        instructions: [
          '拔出开口销取出前后 B05S-RX 树脂来令片，检查剩余厚度（<0.5mm必须换新）。',
          '检查 RT10 中锁碟片是否偏摆及锁紧环是否松动，用异丙醇彻底擦净正反摩擦面。',
          '检查刹车手感是否软绵（若行程过深或进气，需使用Shimano矿物油漏斗进行顶注排空气）。',
        ],
      },
      {
        id: 'fo_6',
        title: '拆洗 10-51T 飞轮、13T 导轮与检查尾勾垂直度',
        durationMin: 12,
        focusParts: ['cassette', 'rear_derailleur'],
        recommendedExplode: 0.8,
        cameraFocus: { position: [-0.55, 0.36, 1.12], target: [-0.56, 0.30, 0.1] },
        tools: ['飞轮套筒 TL-LR15', '链条鞭', '3mm / 5mm内六角'],
        torque: '飞轮锁紧盖 40 N·m · 后拨安装螺丝 8–10 N·m',
        instructions: [
          '拆洗 10-51T 银色飞轮并复装锁紧至 40 N·m；拆洗 Deore 后拨上下13T导轮并润滑衬套。',
          '从正后方观察尾勾与后拨导腿是否垂直于地面，12速对尾勾垂直度极为敏感，确保无摔车内弯。',
        ],
      },
      {
        id: 'fo_7',
        title: '全车复装、扭矩复核与穿链上油',
        durationMin: 12,
        focusParts: ['frame', 'crankset', 'chain', 'saddle_post', 'front_wheel', 'rear_wheel'],
        recommendedExplode: 0.15,
        cameraFocus: { position: [0.15, 0.92, 2.35], target: [0.0, 0.56, 0.0] },
        tools: ['扭力扳手', '魔术扣钳', '防水黄油', '链条油'],
        instructions: [
          '座管薄涂黄油按原标记插回锁紧；Deore牙盘穿入涂油轴芯，先拧梅花预压盖→按防脱片→交替锁紧左曲柄至 12–14 N·m，脚踏涂油锁紧。',
          '取下防抱死块装回前后轮（确认快拆弹簧小头朝内），穿回12速链条（印字面朝外）并逐节上油擦干。',
        ],
      },
      {
        id: 'fo_8',
        title: '落地前安全三项终检（转向 / 制动 / 12速变速）',
        durationMin: 7,
        focusParts: ['headset', 'front_brake', 'rear_brake', 'rear_derailleur'],
        recommendedExplode: 0.0,
        cameraFocus: { position: [0.15, 0.92, 2.35], target: [0.0, 0.56, 0.0] },
        tools: ['5mm内六角扳手'],
        instructions: [
          '转向检查：捏紧前刹前后推车，手指摸头管与叉肩交界处确认零松旷，同时抬起前轮左右摆把顺滑无阻滞。',
          '制动检查：空转前后轮确认无蹭碟，低速试骑急刹测试前后 MT200 制动力均衡。',
          '变速检查：开启Shadow+后逐档切换1–12速覆盖10T到51T，确认51T不掉入辐条且不磨导腿挡片。',
        ],
      },
    ],
  },
];

export const TORQUE_QUICK_TABLE: {
  part: string;
  fastener: string;
  torque: string;
  tool: string;
}[] = [
  { part: '把立顶盖', fastener: '预压螺丝 M6', torque: '1.5–2.5 N·m', tool: '5mm 内六角' },
  { part: '把立锁舵管', fastener: '侧边双螺丝 M5', torque: '5–6 N·m', tool: '4mm / 5mm 内六角' },
  { part: '把立锁车把', fastener: '面板四颗螺丝 (X字锁)', torque: '5 N·m', tool: '4mm 内六角' },
  { part: '刹把与指拨', fastener: 'BL-MT200 / SL-M6100 夹环', torque: '4–5 N·m', tool: '4mm / 5mm 内六角' },
  { part: '座管夹', fastener: '34.9mm 管夹螺丝/快拆', torque: '5–6 N·m', tool: '5mm 内六角' },
  { part: '座垫夹头', fastener: '座轨双螺丝', torque: '7–9 N·m', tool: '5mm 内六角' },
  { part: '油压碟刹夹器', fastener: 'BR-MT200 安装螺丝', torque: '6–8 N·m', tool: '5mm 内六角' },
  { part: '中锁碟片', fastener: 'RT10 锁紧环', torque: '40 N·m', tool: 'TL-LR15 中锁套筒' },
  { part: 'Deore 后拨', fastener: 'B轴安装 / 13T导轮螺丝', torque: '8–10 / 2.5–5 N·m', tool: '5mm / 3mm 内六角' },
  { part: 'BSA 外置中轴', fastener: '73mm 左右培林碗杯', torque: '35–50 N·m', tool: '16齿中轴扳手 TL-FC32' },
  { part: 'Deore 左曲柄', fastener: '双M6夹紧螺丝 / 梅花预压盖', torque: '12–14 / 1 N·m', tool: '5mm 内六角 / TL-FC16' },
  { part: 'VP 脚踏', fastener: '左反牙 / 右正牙', torque: '35–40 N·m', tool: '15mm 脚踏扳手' },
  { part: '12速银色飞轮', fastener: 'CS-M6100 Micro Spline 锁紧盖', torque: '40 N·m', tool: 'TL-LR15 + 链条鞭' },
];
