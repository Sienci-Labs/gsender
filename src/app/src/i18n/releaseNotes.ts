/**
 * gSender 发行说明（Release Notes）运行时译文映射
 * 发行说明正文来自远端 /api/releasenotes（英文），此处按英文原文做界面语言映射覆盖，
 * 使中文、法文界面下的发行说明正文同样显示译文；未收录的条目自动回退英文原文。
 * key = 英文原文，value = 目标语言译文
 */

export type ReleaseNoteLanguage = 'zh-CN' | 'fr-CA';

const ZH_CN: Record<string, string> = {
    "Removed corner selection on probing feature entirely.  All corners have been reset to bottom left.": "完全移除了探测功能中的角点选择，所有角点已重置为左下角。",
    "Flexible tool change routine again working as expected and not just silently completing each step.": "柔性换刀流程恢复正常工作，不再只是静默走完每一步。",
    "Added $290, $291, $292, and $293 to config page for custom homing pulloffs when compiled in to grblHAL as option": "配置页新增 $290、$291、$292、$293，用于在编译进 grblHAL 时作为选项自定义回零偏移",
    "Updated MK3 profiles": "更新 MK3 机型配置。",
    "Notifications are again notifying on Alarms and Errors in the notification center (apart from homing)": "通知中心重新对报警与错误发出通知（回零除外）。",
    "Added Voron Cascade profile": "新增 Voron Cascade 机型配置。",
    "Toolchange ack keybind no longer gated behind non-Tool state so should be usable again": "换刀确认快捷键不再受非刀具状态限制，应可重新使用。",
    "Pulloff uses $27 if home on 0 bit not set for various Z actions instead of a fixed value in several places": "多处 Z 轴动作在未设置 0 位回零时，偏移改用 $27，而不再使用固定值。",
    "Pause button now disabled when workflow already paused/in a hold state": "工作流程已暂停或处于保持状态时，暂停按钮现在会被禁用。",
    "Fix for $I polling running endlessly in situations where AXS is never reported by the controller.": "修复控制器从不上报 $XS 时 $I 轮询无限运行的问题。",
    "In cases where AXS not parsed by controller for grblHAL, default to counting position values reported by firmware.": "若控制器未解析 grblHAL 的 $XS，则默认统计固件上报的位置数值。",
    "$G types in console now correctly echoes the response in the console instead of being swallowed by the backend.": "控制台中的 $G 类型现在能正确回显响应，不再被后端吞掉。",
    "Added new config option - portrait macro bar - which adds usable macros at the bottom of the screen in portrait mode": "新增配置项——竖屏宏栏，在竖屏模式下于屏幕底部提供可用的宏。",
    "Update styling on next button and text in dark mode in Accessory Install wizards": "更新配件安装向导中「下一步」按钮与文字在深色模式下的样式。",
    "Added LongMill MK3 profiles.": "新增 LongMill MK3 机型配置。",
    "Added flashing path for new SLB-Lite using `$UF2`.": "新增使用 `$UF2` 为新型 SLB-Lite 刷写固件的路径。",
    "Added TLS installation wizard to the accessory installation tool.": "在配件安装工具中新增 TLS 安装向导。",
    "Added ability to specify feed rate on final probe movements — default `0` continues to use `G0`; any other value uses `G1 Fx` where `x` is the configured value.": "新增为最终探测动作指定进给速率的能力——默认值 `0` 继续使用 `G0`；其他数值使用 `G1 Fx`，其中 `x` 为配置的数值。",
    "SD tool now allows uploading multiple files at the same time.": "SD 工具现在支持同时上传多个文件。",
    "Added pending toolchange state to the toolchange wizard while already-planned lines finish their motions, and delayed wizard appearance until closer to the actual `M6` command.": "换刀向导新增待换刀状态，用于在已规划的行完成动作时保持等待，并延后向导出现时间，使其更接近实际执行 `M6` 命令的时刻。",
    "Updating the toolchange passthrough setting now updates the controller without reconnecting or reloading a file.": "更新换刀直通设置现在会直接更新控制器，无需重新连接或重新加载文件。",
    "Updating the passthrough setting in Config updates that option without requiring a file reload or reconnect.": "在配置中更新直通设置会更新该选项，无需重新加载文件或重新连接。",
    "No longer swaps spindle min/max for grblHAL, so PWM can be used as a laser without issues.": "不再为 grblHAL 交换主轴最小值/最大值，因此 PWM 可作为激光正常使用。",
    "`pos{axis}` and `mpos{axis}` feeder variables are now always returned in mm, regardless of report-in-inches (`$13`) status.": "`pos{axis}` 与 `mpos{axis}` 进给变量现在始终以毫米返回，无论是否启用英寸报告（`$13`）。",
    "Homing status on connect for already-homed grblHAL devices is now more consistent.": "已回零的 grblHAL 设备在连接时的回零状态现在更加一致。",
    "Tool probe status now allows positive values — only `0` is considered unprobed.": "刀具探测状态现在允许正值——只有 `0` 被视为未探测。",
    "Probe status badge in the tool timeline now only shows when using grblHAL with ATC=1 (tc.macro exists).": "刀具时间线中的探测状态徽标现在仅在使用 grblHAL 且 ATC=1（存在 tc.macro）时显示。",
    "Added background to job progress line count for readability when the visualizer is disabled.": "为任务进度行数添加背景，以便在可视化器关闭时更易阅读。",
    "ATC options tool is now disabled if no SD card is mounted.": "未安装 SD 卡时，ATC 选项工具现在会被禁用。",
    "Improved reliability of Config Store truncation.": "提升配置存储截断处理的可靠性。",
    "Added various updates to prevent the ConfigStore file (sender_rc) from becoming corrupted.": "新增多项更新，防止 ConfigStore 文件（sender_rc）损坏。",
    "Corrupted ConfigStore files no longer block application startup.": "损坏的 ConfigStore 文件不再阻止应用启动。",
    "Various firmware updates for the latest grblHAL core version.": "针对最新 grblHAL 核心版本的多项固件更新。",
    "Updated grblHAL profiles for the new firmware release — mostly related to laser/PWM2 behaviors.": "为新固件版本更新 grblHAL 配置——主要涉及激光/PWM2 行为。",
    "Entering laser mode on grblHAL no longer swaps `$30` and `$31` with the laser equivalents.": "在 grblHAL 中进入激光模式不再将 `$30` 和 `$31` 替换为激光等效值。",
    "Fixed tool timeline not reflecting the remapped tool number after minimizing.": "修复最小化后刀具时间线未反映重新映射的刀具编号的问题。",
    "Fixed issue where opening the run probe dialog with connectivity would cause all future connectivity tests to pass immediately.": "修复在联网状态下打开运行探测对话框后，后续所有连通性测试都会立即通过的问题。",
    "Fixed issue where restoring an altered EEPROM value in Config without applying wouldn't update the UI with the correct value in the Config tool.": "修复在配置中还原被修改的 EEPROM 值但未应用时，配置工具界面未显示正确数值的问题。",
    "Fixed toggling single-axis homing on and then off in the on-state not showing the original \"go to\" buttons.": "修复在开启状态下切换单轴回零后再关闭时，未显示原有「前往」按钮的问题。",
    "Fixed backwards logic on the park shortcut, allowing usage when homed.": "修复停靠快捷键逻辑反向的问题，回零后可正常使用。",
    "Fixed job progress not updating correctly after a tool change was handled via one of the wizard strategies.": "修复通过向导策略处理换刀后任务进度未能正确更新的问题。",
    "Updated firmware defaults to better account for TLS/probe misconfiguration scenarios": "更新固件默认值，更好地应对 TLS/探测配置错误的情况",
    "Various firmware default updates and compatibility improvements for newer firmware versions": "针对较新固件版本的多项默认值更新与兼容性改进",
    "Uploading to SD cards over ethernet is working correctly again": "通过以太网向 SD 卡上传又能正常工作了",
    "Laser power slider now behaves as expected on newer firmware": "激光功率滑块在新固件上表现正常",
    "Spindle selector now works correctly on newer firmware": "主轴选择器在新固件上工作正常",
    "Laser offsets now map correctly to the updated Config key structure": "激光偏移现在能正确映射到更新后的配置键结构",
    "Flash utility will now automatically select grblHAL firmware when `SLB_DFU` is detected": "检测到 `SLB_DFU` 时，刷写工具现在会自动选择 grblHAL 固件",
    "Exiting rotary mode will once again properly restore previous machine values": "退出旋转模式将再次正确恢复先前的机床数值",
    "Spindle commands are no longer sent when the spindle list is empty": "主轴列表为空时不再发送主轴命令",
    "Non-enabled spindles will no longer appear in the spindle dropdown list": "未启用的主轴不再出现在主轴下拉列表中",
    "Spindle dropdown will now attempt to refresh itself automatically if empty in the Spindle/Laser drawer": "若主轴/激光抽屉中的主轴下拉列表为空，现在会自动尝试刷新",
    "Numerous visual and workflow improvements to the tool change wizard": "换刀向导的大量视觉与流程改进",
    "Tool change wizard will now resume the spindle before returning to the previous XY position": "换刀向导现在会在返回先前 XY 位置前先恢复主轴",
    "Tool change wizard and tool timeline now display annotation comments when no ATC nickname is set": "未设置 ATC 昵称时，换刀向导与刀具时间线现在会显示注释内容",
    "Removed probed/unprobed status on firmware versions without a tool table": "在没有刀具表的固件版本上移除了已探测/未探测状态",
    "ATC Config will now send default values on first install": "ATC 配置现在会在首次安装时发送默认值",
    "ATC config will now warn when unable to read the stored configuration values.": "当无法读取已存储的配置值时，ATC 配置现在会给出警告。",
    "Squaring and motor tuning workflows now share the same jog popover for a more consistent experience": "找正与电机调校流程现在共用同一个点动浮层，体验更一致",
    "Spindle delay behaviour has been updated and is now an explicit configurable option for forced insertion when needed": "主轴延迟行为已更新，现在是一个显式的可配置选项，可在需要时强制插入",
    "Macros can now send realtime commands": "宏现在可以发送实时命令",
};

const FR_CA: Record<string, string> = {
    "Removed corner selection on probing feature entirely.  All corners have been reset to bottom left.": "Suppression complète de la sélection des coins dans la fonction de palpage. Tous les coins sont désormais réinitialisés au coin inférieur gauche.",
    "Flexible tool change routine again working as expected and not just silently completing each step.": "La routine de changement d'outil flexible fonctionne de nouveau comme prévu et ne se contente plus de terminer silencieusement chaque étape.",
    "Added $290, $291, $292, and $293 to config page for custom homing pulloffs when compiled in to grblHAL as option": "Ajout de $290, $291, $292 et $293 à la page de configuration pour des décalages de retour à l'origine personnalisés lors d'une compilation dans grblHAL en option",
    "Updated MK3 profiles": "Mise à jour des profils MK3.",
    "Notifications are again notifying on Alarms and Errors in the notification center (apart from homing)": "Les notifications signalent de nouveau les alarmes et les erreurs dans le centre de notifications (sauf le retour à l'origine).",
    "Added Voron Cascade profile": "Ajout du profil Voron Cascade.",
    "Toolchange ack keybind no longer gated behind non-Tool state so should be usable again": "Le raccourci d'acquittement du changement d'outil n'est plus conditionné à l'état hors outil et devrait donc être de nouveau utilisable.",
    "Pulloff uses $27 if home on 0 bit not set for various Z actions instead of a fixed value in several places": "Le décalage utilise $27 si le retour à l'origine sur le bit 0 n'est pas défini pour diverses actions Z, au lieu d'une valeur fixe à plusieurs endroits.",
    "Pause button now disabled when workflow already paused/in a hold state": "Le bouton Pause est désormais désactivé lorsque le flux de travail est déjà en pause ou en état de maintien.",
    "Fix for $I polling running endlessly in situations where AXS is never reported by the controller.": "Correction de l'interrogation de $I qui s'exécutait sans fin lorsque $XS n'était jamais rapporté par le contrôleur.",
    "In cases where AXS not parsed by controller for grblHAL, default to counting position values reported by firmware.": "Lorsque $XS n'est pas analysé par le contrôleur pour grblHAL, on compte par défaut les valeurs de position rapportées par le micrologiciel.",
    "$G types in console now correctly echoes the response in the console instead of being swallowed by the backend.": "Les types $G dans la console renvoient maintenant correctement la réponse dans la console au lieu d'être absorbés par le backend.",
    "Added new config option - portrait macro bar - which adds usable macros at the bottom of the screen in portrait mode": "Ajout d'une nouvelle option de configuration — barre de macros en mode portrait — qui ajoute des macros utilisables au bas de l'écran en mode portrait.",
    "Update styling on next button and text in dark mode in Accessory Install wizards": "Mise à jour du style du bouton suivant et du texte en mode sombre dans les assistants d'installation d'accessoires.",
    "Added LongMill MK3 profiles.": "Ajout des profils LongMill MK3.",
    "Added flashing path for new SLB-Lite using `$UF2`.": "Ajout d'un chemin de flashage pour le nouveau SLB-Lite à l'aide de `$UF2`.",
    "Added TLS installation wizard to the accessory installation tool.": "Ajout d'un assistant d'installation TLS à l'outil d'installation d'accessoires.",
    "Added ability to specify feed rate on final probe movements — default `0` continues to use `G0`; any other value uses `G1 Fx` where `x` is the configured value.": "Ajout de la possibilité de préciser la vitesse d'avance des mouvements de palpage finaux — la valeur par défaut `0` continue d'utiliser `G0` ; toute autre valeur utilise `G1 Fx`, où `x` est la valeur configurée.",
    "SD tool now allows uploading multiple files at the same time.": "L'outil SD permet maintenant de téléverser plusieurs fichiers en même temps.",
    "Added pending toolchange state to the toolchange wizard while already-planned lines finish their motions, and delayed wizard appearance until closer to the actual `M6` command.": "Ajout d'un état de changement d'outil en attente à l'assistant de changement d'outil pendant que les lignes déjà planifiées terminent leurs mouvements, et report de l'apparition de l'assistant jusqu'à la commande `M6` réelle.",
    "Updating the toolchange passthrough setting now updates the controller without reconnecting or reloading a file.": "La mise à jour du réglage de transmission directe du changement d'outil met maintenant à jour le contrôleur sans reconnexion ni rechargement de fichier.",
    "Updating the passthrough setting in Config updates that option without requiring a file reload or reconnect.": "La mise à jour du réglage de transmission directe dans la configuration met à jour cette option sans rechargement de fichier ni reconnexion.",
    "No longer swaps spindle min/max for grblHAL, so PWM can be used as a laser without issues.": "Les valeurs min/max de la broche ne sont plus interverties pour grblHAL, de sorte que le PWM peut être utilisé comme laser sans problème.",
    "`pos{axis}` and `mpos{axis}` feeder variables are now always returned in mm, regardless of report-in-inches (`$13`) status.": "Les variables d'avance `pos{axis}` et `mpos{axis}` sont maintenant toujours retournées en mm, quel que soit l'état du rapport en pouces (`$13`).",
    "Homing status on connect for already-homed grblHAL devices is now more consistent.": "L'état de retour à l'origine à la connexion pour les appareils grblHAL déjà ramenés à l'origine est maintenant plus cohérent.",
    "Tool probe status now allows positive values — only `0` is considered unprobed.": "L'état de palpage de l'outil accepte maintenant les valeurs positives — seul `0` est considéré comme non palpé.",
    "Probe status badge in the tool timeline now only shows when using grblHAL with ATC=1 (tc.macro exists).": "Le badge d'état de palpage dans la chronologie des outils ne s'affiche désormais que lors de l'utilisation de grblHAL avec ATC=1 (tc.macro existe).",
    "Added background to job progress line count for readability when the visualizer is disabled.": "Ajout d'un fond au compteur de lignes de progression du travail pour en faciliter la lecture lorsque le visualiseur est désactivé.",
    "ATC options tool is now disabled if no SD card is mounted.": "L'outil d'options ATC est maintenant désactivé si aucune carte SD n'est montée.",
    "Improved reliability of Config Store truncation.": "Amélioration de la fiabilité de la troncature du magasin de configuration.",
    "Added various updates to prevent the ConfigStore file (sender_rc) from becoming corrupted.": "Ajout de diverses mises à jour pour éviter la corruption du fichier ConfigStore (sender_rc).",
    "Corrupted ConfigStore files no longer block application startup.": "Les fichiers ConfigStore corrompus ne bloquent plus le démarrage de l'application.",
    "Various firmware updates for the latest grblHAL core version.": "Diverses mises à jour du micrologiciel pour la dernière version du cœur grblHAL.",
    "Updated grblHAL profiles for the new firmware release — mostly related to laser/PWM2 behaviors.": "Mise à jour des profils grblHAL pour la nouvelle version du micrologiciel — principalement liée aux comportements laser/PWM2.",
    "Entering laser mode on grblHAL no longer swaps `$30` and `$31` with the laser equivalents.": "L'entrée en mode laser sur grblHAL n'échange plus `$30` et `$31` avec les équivalents laser.",
    "Fixed tool timeline not reflecting the remapped tool number after minimizing.": "Correction de la chronologie des outils qui ne reflétait pas le numéro d'outil remappé après minimisation.",
    "Fixed issue where opening the run probe dialog with connectivity would cause all future connectivity tests to pass immediately.": "Correction d'un problème où l'ouverture de la boîte de dialogue de palpage avec connectivité faisait réussir immédiatement tous les tests de connectivité suivants.",
    "Fixed issue where restoring an altered EEPROM value in Config without applying wouldn't update the UI with the correct value in the Config tool.": "Correction d'un problème où la restauration d'une valeur EEPROM modifiée dans la configuration, sans application, n'actualisait pas l'interface avec la valeur correcte dans l'outil de configuration.",
    "Fixed toggling single-axis homing on and then off in the on-state not showing the original \"go to\" buttons.": "Correction d'un problème où l'activation puis la désactivation du retour à l'origine mono-axe ne réaffichait pas les boutons « aller à » d'origine.",
    "Fixed backwards logic on the park shortcut, allowing usage when homed.": "Correction de la logique inversée du raccourci de stationnement, permettant son utilisation une fois le retour à l'origine effectué.",
    "Fixed job progress not updating correctly after a tool change was handled via one of the wizard strategies.": "Correction de la progression du travail qui ne se mettait pas correctement à jour après un changement d'outil géré par l'une des stratégies de l'assistant.",
    "Updated firmware defaults to better account for TLS/probe misconfiguration scenarios": "Mise à jour des valeurs par défaut du micrologiciel pour mieux tenir compte des scénarios de mauvaise configuration TLS/palpage",
    "Various firmware default updates and compatibility improvements for newer firmware versions": "Diverses mises à jour des valeurs par défaut et améliorations de compatibilité pour les versions de micrologiciel plus récentes",
    "Uploading to SD cards over ethernet is working correctly again": "Le téléversement vers les cartes SD par Ethernet fonctionne de nouveau correctement",
    "Laser power slider now behaves as expected on newer firmware": "Le curseur de puissance laser se comporte désormais comme prévu sur les micrologiciels plus récents",
    "Spindle selector now works correctly on newer firmware": "Le sélecteur de broche fonctionne maintenant correctement sur les micrologiciels plus récents",
    "Laser offsets now map correctly to the updated Config key structure": "Les décalages laser correspondent maintenant correctement à la nouvelle structure de clés de configuration",
    "Flash utility will now automatically select grblHAL firmware when `SLB_DFU` is detected": "L'utilitaire de flashage sélectionne maintenant automatiquement le micrologiciel grblHAL lorsque `SLB_DFU` est détecté",
    "Exiting rotary mode will once again properly restore previous machine values": "La sortie du mode rotatif restaure de nouveau correctement les valeurs précédentes de la machine",
    "Spindle commands are no longer sent when the spindle list is empty": "Les commandes de broche ne sont plus envoyées lorsque la liste de broches est vide",
    "Non-enabled spindles will no longer appear in the spindle dropdown list": "Les broches non activées n'apparaissent plus dans la liste déroulante des broches",
    "Spindle dropdown will now attempt to refresh itself automatically if empty in the Spindle/Laser drawer": "La liste déroulante des broches tente maintenant de s'actualiser automatiquement si elle est vide dans le tiroir Broche/Laser",
    "Numerous visual and workflow improvements to the tool change wizard": "Nombreuses améliorations visuelles et de flux de travail de l'assistant de changement d'outil",
    "Tool change wizard will now resume the spindle before returning to the previous XY position": "L'assistant de changement d'outil redémarre maintenant la broche avant de revenir à la position XY précédente",
    "Tool change wizard and tool timeline now display annotation comments when no ATC nickname is set": "L'assistant de changement d'outil et la chronologie des outils affichent maintenant les commentaires d'annotation lorsqu'aucun surnom ATC n'est défini",
    "Removed probed/unprobed status on firmware versions without a tool table": "Suppression de l'état palpé/non palpé sur les versions de micrologiciel sans table d'outils",
    "ATC Config will now send default values on first install": "La configuration ATC envoie maintenant les valeurs par défaut lors de la première installation",
    "ATC config will now warn when unable to read the stored configuration values.": "La configuration ATC avertit maintenant lorsqu'elle ne peut pas lire les valeurs de configuration enregistrées.",
    "Squaring and motor tuning workflows now share the same jog popover for a more consistent experience": "Les flux de mise d'équerre et de réglage des moteurs partagent maintenant le même popover de jog pour une expérience plus cohérente",
    "Spindle delay behaviour has been updated and is now an explicit configurable option for forced insertion when needed": "Le comportement du délai de broche a été mis à jour et constitue désormais une option configurable explicite pour une insertion forcée au besoin",
    "Macros can now send realtime commands": "Les macros peuvent maintenant envoyer des commandes en temps réel",
};

const TABLES: Record<ReleaseNoteLanguage, Record<string, string>> = {
    'zh-CN': ZH_CN,
    'fr-CA': FR_CA,
};

const normalizeNote = (note: string) =>
    note.replace(/\s+/g, ' ').replace(/\u00a0/g, ' ').trim();

const NORMALIZED: Record<string, Record<string, string>> = (() => {
    const result: Record<string, Record<string, string>> = {};
    (Object.keys(TABLES) as ReleaseNoteLanguage[]).forEach((language) => {
        const table: Record<string, string> = {};
        Object.keys(TABLES[language]).forEach((key) => {
            table[normalizeNote(key)] = TABLES[language][key];
        });
        result[language] = table;
    });
    return result;
})();

/**
 * 解析界面语言到发行说明支持的语言：zh 系列 → zh-CN，fr 系列 → fr-CA，其余返回 null（保留英文）
 */
export function resolveReleaseNoteLanguage(language?: string | null) {
    if (!language) return null;
    const value = language.toLowerCase();
    if (value.startsWith('zh')) return 'zh-CN' as const;
    if (value.startsWith('fr')) return 'fr-CA' as const;
    return null;
}

/**
 * 按当前界面语言获取发行说明条目的译文，未命中时回退英文原文
 */
export function translateReleaseNote(
    note: string,
    language?: string | null,
): string {
    const resolved = resolveReleaseNoteLanguage(language);
    if (!resolved) return note;
    const table = NORMALIZED[resolved];
    if (!table) return note;
    const direct = table[note];
    if (direct) return direct;
    return table[normalizeNote(note)] ?? note;
}
