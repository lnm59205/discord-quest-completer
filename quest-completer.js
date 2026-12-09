/**
 * Discord Quest Auto-Completer (Updated & Resilient)
 * -------------------------------------------------
 * Khắc phục các lỗi khiến script cũ ngừng hoạt động:
 *  1. Không hardcode tên export (.Z, .ZP, .Ay, .A) — tự động quét toàn bộ exports của Webpack.
 *  2. Hỗ trợ cả taskConfig lẫn taskConfigV2.
 *  3. Tự động xử lý nhiều quest liên tiếp, hỗ trợ tự động nhận quest (tuỳ chọn).
 *  4. Dọn dẹp hook sạch sẽ khi hoàn thành hoặc khi gọi window.__questCompleterStop().
 *
 * Cách dùng:
 *  - Mở Discord Desktop App (Ctrl+Shift+I để mở DevTools -> tab Console).
 *  - Dán toàn bộ nội dung file này và nhấn Enter.
 *  - Nếu muốn dừng giữa chừng, gõ: window.__questCompleterStop()
 */

(async function DiscordQuestCompleter() {
    "use strict";

    // =========================================================================
    // CẤU HÌNH
    // =========================================================================
    const CONFIG = {
        // Tự động nhận (Enroll) các quest chưa nhận nếu còn hạn
        AUTO_ENROLL: true,
        // Bỏ qua các quest không thể làm trên client (ví dụ Xbox/PlayStation)
        SKIP_UNSUPPORTED: true,
        // Khoảng nghỉ ngẫu nhiên giữa các quest giống thao tác người thật (ms)
        DELAY_BETWEEN_QUESTS_MIN_MS: 3500,
        DELAY_BETWEEN_QUESTS_MAX_MS: 7500,
        // Tốc độ xem video: 1 = đúng tốc độ thật (1s/giây)
        VIDEO_SPEED: 1,
        // Chu kỳ gửi tiến độ video (giây) giống trình phát video thật của Discord
        VIDEO_REPORT_INTERVAL_MIN_SEC: 5,
        VIDEO_REPORT_INTERVAL_MAX_SEC: 9,
    };

    // Dừng phiên chạy cũ nếu có
    if (typeof window.__questCompleterStop === "function") {
        window.__questCompleterStop(true);
    }

    const log = (msg, ...args) => console.log(`%c[QuestCompleter]%c ${msg}`, "color:#5865F2;font-weight:bold", "color:inherit", ...args);
    const warn = (msg, ...args) => console.warn(`%c[QuestCompleter]%c ${msg}`, "color:#FEE75C;font-weight:bold", "color:inherit", ...args);
    const err = (msg, ...args) => console.error(`%c[QuestCompleter]%c ${msg}`, "color:#ED4245;font-weight:bold", "color:inherit", ...args);

    // =========================================================================
    // 1. TRÍCH XUẤT WEBPACK MODULES (DYNAMIC, KHÔNG PHỤ THUỘC TÊN EXPORT)
    // =========================================================================
    if (typeof window.webpackChunkdiscord_app === "undefined") {
        err("Không tìm thấy webpackChunkdiscord_app. Hãy chạy script này trong ứng dụng Discord!");
        return;
    }

    let wpRequire;
    try {
        delete window.$;
        wpRequire = window.webpackChunkdiscord_app.push([[Symbol()], {}, (r) => r]);
        window.webpackChunkdiscord_app.pop();
    } catch (e) {
        err("Lỗi khi hook webpackChunkdiscord_app:", e);
        return;
    }

    const moduleCache = Object.values(wpRequire.c || {});

    /**
     * Quét tất cả exports của mọi module trong cache (cả module.exports lẫn các property con)
     * để tìm object thoả mãn hàm kiểm tra `predicate`.
     */
    function findExport(predicate) {
        for (const mod of moduleCache) {
            const exports = mod?.exports;
            if (!exports || typeof exports !== "object") continue;

            // Kiểm tra trực tiếp exports
            try {
                if (predicate(exports)) return exports;
            } catch (_) {}

            // Kiểm tra các key export con (.Z, .ZP, .Ay, .A, .default, v.v.)
            for (const key of Object.keys(exports)) {
                const val = exports[key];
                if (!val || (typeof val !== "object" && typeof val !== "function")) continue;
                try {
                    if (predicate(val)) return val;
                } catch (_) {}
            }
        }
        return null;
    }

    function hasMethod(obj, name) {
        return obj && typeof obj[name] === "function";
    }

    // Tất cả Flux Store thật của Discord đều có _dispatchToken là string (tránh nhận nhầm i18n Proxy)
    const isFluxStore = (e) => e && typeof e._dispatchToken === "string";

    const QuestsStore = findExport(
        (e) => isFluxStore(e) && e.quests instanceof Map && hasMethod(e, "getQuest")
    );
    const RunningGameStore = findExport(
        (e) => isFluxStore(e) && hasMethod(e, "getRunningGames") && hasMethod(e, "getGameForPID")
    );
    const ApplicationStreamingStore = findExport(
        (e) => isFluxStore(e) && hasMethod(e, "getStreamerActiveStreamMetadata")
    );
    const ChannelStore = findExport(
        (e) => isFluxStore(e) && hasMethod(e, "getSortedPrivateChannels") && hasMethod(e, "getChannel")
    );
    const GuildChannelStore = findExport(
        (e) => isFluxStore(e) && hasMethod(e, "getAllGuilds")
    );
    const FluxDispatcher = findExport(
        (e) =>
            hasMethod(e, "dispatch") &&
            hasMethod(e, "subscribe") &&
            hasMethod(e, "unsubscribe") &&
            e._actionHandlers &&
            typeof e._actionHandlers === "object"
    );
    const api = findExport(
        (e) =>
            hasMethod(e, "get") &&
            hasMethod(e, "post") &&
            hasMethod(e, "put") &&
            hasMethod(e, "del") &&
            !hasMethod(e, "dispatch")
    );

    const missing = [];
    if (!QuestsStore) missing.push("QuestsStore");
    if (!RunningGameStore) missing.push("RunningGameStore");
    if (!ApplicationStreamingStore) missing.push("ApplicationStreamingStore");
    if (!ChannelStore) missing.push("ChannelStore");
    if (!GuildChannelStore) missing.push("GuildChannelStore");
    if (!FluxDispatcher) missing.push("FluxDispatcher");
    if (!api) missing.push("api");

    if (missing.length > 0) {
        err("Không tìm thấy các module nội bộ:", missing.join(", "));
        err("Có thể Discord vừa thay đổi cấu trúc store hoặc bạn đang chạy ở trang không phải app.");
        return;
    }

    log("Đã kết nối thành công tới toàn bộ Webpack Stores.");

    // =========================================================================
    // 2. QUẢN LÝ DỪNG & KHÔI PHỤC HOOK
    // =========================================================================
    let aborted = false;
    const cleanups = [];

    window.__questCompleterStop = (silent = false) => {
        aborted = true;
        while (cleanups.length > 0) {
            const fn = cleanups.pop();
            try {
                fn();
            } catch (_) {}
        }
        if (!silent) {
            warn("Đã dừng QuestCompleter và khôi phục trạng thái gốc của Discord.");
        }
    };

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const sleepRandom = (min, max) => sleep(randInt(min, max));

    // =========================================================================
    // 3. LẤY DANH SÁCH QUEST
    // =========================================================================
    const SUPPORTED_TASKS = [
        "WATCH_VIDEO",
        "WATCH_VIDEO_ON_MOBILE",
        "PLAY_ON_DESKTOP",
        "PLAY_ON_DESKTOP_V2",
        "STREAM_ON_DESKTOP",
        "PLAY_ACTIVITY",
    ];

    function normalizeApiQuest(q) {
        if (!q || q.userStatus) return q;
        const us = q.user_status;
        return {
            ...q,
            userStatus: us
                ? {
                      enrolledAt: us.enrolled_at,
                      completedAt: us.completed_at,
                      claimedAt: us.claimed_at,
                      progress: us.progress || {},
                      streamProgressSeconds: us.stream_progress_seconds || 0,
                  }
                : null,
        };
    }

    async function getAllQuests() {
        let list = [];
        if (QuestsStore.quests instanceof Map && QuestsStore.quests.size > 0) {
            list = Array.from(QuestsStore.quests.values());
        } else {
            try {
                const res = await api.get({ url: "/quests/@me" });
                const raw = res?.body?.quests || [];
                list = raw.map(normalizeApiQuest);
            } catch (e) {
                warn("Không thể tải danh sách quest từ /quests/@me:", e?.status || e);
            }
        }
        return list;
    }

    function getTaskConfig(quest) {
        return quest?.config?.taskConfigV2 || quest?.config?.taskConfig || quest?.config?.task_config_v2 || quest?.config?.task_config || null;
    }

    function getQuestName(quest) {
        return (
            quest?.config?.messages?.questName ||
            quest?.config?.messages?.quest_name ||
            quest?.config?.application?.name ||
            quest?.id
        );
    }

    function getAppInfo(quest, taskName) {
        const tc = getTaskConfig(quest);
        const taskApp = tc?.tasks?.[taskName]?.applications?.[0];
        const app = quest?.config?.application || taskApp || {};
        const appId =
            app.id ||
            quest?.config?.application_id ||
            quest?.config?.applicationId ||
            null;
        const appName = app.name || getQuestName(quest);
        return { appId, appName };
    }

    const isApp = typeof DiscordNative !== "undefined";
    const TASK_PRIORITY = {
        WATCH_VIDEO: 1,
        WATCH_VIDEO_ON_MOBILE: 2,
        PLAY_ACTIVITY: 3,
        PLAY_ON_DESKTOP: 4,
        PLAY_ON_DESKTOP_V2: 4,
        STREAM_ON_DESKTOP: 5,
    };

    function filterAndSortQuests(rawList, attemptedIds) {
        const now = Date.now();
        const filtered = rawList.filter((q) => {
            if (!q || q.id === "1412491570820812933") return false; // bỏ qua quest test/internal nếu có
            if (attemptedIds.has(q.id)) return false;
            const startsAt = new Date(q.config?.startsAt || q.config?.starts_at).getTime();
            if (Number.isFinite(startsAt) && startsAt > now) return false;
            const expiresAt = new Date(q.config?.expiresAt || q.config?.expires_at).getTime();
            if (Number.isFinite(expiresAt) && expiresAt <= now) return false;
            if (q.userStatus?.completedAt) return false;

            const tc = getTaskConfig(q);
            if (!tc || !tc.tasks) return false;

            const hasSupported = SUPPORTED_TASKS.some((t) => tc.tasks[t] != null);
            if (!hasSupported && CONFIG.SKIP_UNSUPPORTED) return false;

            if (!q.userStatus?.enrolledAt && !CONFIG.AUTO_ENROLL) return false;
            return true;
        });

        filtered.sort((a, b) => {
            const ta = SUPPORTED_TASKS.find((t) => getTaskConfig(a)?.tasks?.[t] != null);
            const tb = SUPPORTED_TASKS.find((t) => getTaskConfig(b)?.tasks?.[t] != null);
            return (TASK_PRIORITY[ta] || 99) - (TASK_PRIORITY[tb] || 99);
        });
        return filtered;
    }

    const attemptedIds = new Set();
    const rawQuests = await getAllQuests();
    log(`Tổng số quest đọc được từ Discord: ${rawQuests.length}`);

    let allQuests = filterAndSortQuests(rawQuests, attemptedIds);

    if (allQuests.length === 0) {
        warn("Không tìm thấy quest nào khả dụng chưa hoàn thành.");
        warn("Gợi ý: Hãy vào mục Quests trong Discord và bấm 'Accept Quest' trước, hoặc bật AUTO_ENROLL = true trong script.");
        return;
    }

    log(`Tìm thấy ${allQuests.length} quest cần xử lý.`);

    // =========================================================================
    // 4. XỬ LÝ TỪNG LOẠI TASK
    // =========================================================================
    async function ensureEnrolled(quest) {
        if (quest.userStatus?.enrolledAt) return true;
        const name = getQuestName(quest);
        log(`Đang tự động nhận quest: ${name}...`);
        try {
            const res = await api.post({
                url: `/quests/${quest.id}/enroll`,
                body: { location: 11, is_targeted: false },
            });
            if (res?.body) {
                quest.userStatus = {
                    ...(quest.userStatus || {}),
                    enrolledAt: res.body.enrolled_at || new Date().toISOString(),
                    progress: res.body.progress || quest.userStatus?.progress || {},
                };
            }
            await sleepRandom(1800, 3500);
            return true;
        } catch (e) {
            if (e?.status === 404) {
                warn(`[${name}] Quest không khả dụng cho tài khoản này (404), bỏ qua.`);
            } else {
                err(`Không thể enroll quest "${name}":`, e);
            }
            await sleepRandom(800, 1500);
            return false;
        }
    }

    async function handleWatchVideo(quest, taskName, secondsNeeded, initialDone) {
        const name = getQuestName(quest);
        let secondsDone = initialDone;

        log(`[${name}] Bắt đầu xem video (${taskName}) theo tốc độ thật — cần ${secondsNeeded}s (đã xong ${secondsDone}s).`);

        while (!aborted && secondsDone < secondsNeeded) {
            const remaining = secondsNeeded - secondsDone;
            const intervalSec = Math.min(
                remaining,
                randInt(CONFIG.VIDEO_REPORT_INTERVAL_MIN_SEC, CONFIG.VIDEO_REPORT_INTERVAL_MAX_SEC)
            );
            const waitMs = Math.round((intervalSec / CONFIG.VIDEO_SPEED) * 1000);
            await sleep(waitMs);
            if (aborted) return false;

            const nextTimestamp = Math.min(secondsNeeded, secondsDone + intervalSec);
            try {
                const bodyTimestamp =
                    nextTimestamp >= secondsNeeded
                        ? secondsNeeded
                        : Math.min(secondsNeeded, nextTimestamp + Math.random() * 0.4);
                const res = await api.post({
                    url: `/quests/${quest.id}/video-progress`,
                    body: { timestamp: bodyTimestamp },
                });
                secondsDone = nextTimestamp;
                const pct = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));
                log(`[${name}] Tiến độ video: ${secondsDone}/${secondsNeeded}s (${pct}%)`);

                if (res?.body?.completed_at != null || secondsDone >= secondsNeeded) {
                    log(`[${name}] Đã hoàn thành!`);
                    return true;
                }
            } catch (e) {
                warn(`[${name}] Lỗi gửi video-progress, thử lại sau 4s...`, e?.status || e);
                await sleepRandom(3500, 5000);
            }
        }
        return false;
    }

    async function handlePlayOnDesktop(quest, taskName, secondsNeeded, initialDone) {
        const name = getQuestName(quest);
        if (!isApp) {
            warn(`[${name}] ${taskName} chỉ hoạt động trên Discord Desktop App (không chạy trên trình duyệt web). Bỏ qua.`);
            return false;
        }

        const { appId, appName } = getAppInfo(quest, taskName);
        if (!appId) {
            warn(`[${name}] Không tìm thấy Application ID trong cấu hình quest. Bỏ qua.`);
            return false;
        }

        log(`[${name}] Đang lấy thông tin ứng dụng ${appName} (${appId})...`);
        const res = await api.get({ url: `/applications/public?application_ids=${appId}` });
        const appData = res?.body?.[0];
        if (!appData) {
            err(`[${name}] Không lấy được thông tin ứng dụng từ Discord API.`);
            return false;
        }

        const winExe = appData.executables?.find((x) => x.os === "win32");
        const exeName = winExe ? winExe.name.replace(">", "") : `${appData.name.replace(/[^a-zA-Z0-9]/g, "")}.exe`;
        const pid = Math.floor(Math.random() * 30000) + 1000;

        const fakeGame = {
            cmdLine: `C:\\Program Files\\${appData.name}\\${exeName}`,
            exeName,
            exePath: `c:/program files/${appData.name.toLowerCase()}/${exeName}`,
            hidden: false,
            isLauncher: false,
            id: appId,
            name: appData.name,
            pid,
            pidPath: [pid],
            processName: appData.name,
            start: Date.now(),
        };

        const realGames = RunningGameStore.getRunningGames();
        const realGetRunningGames = RunningGameStore.getRunningGames.bind(RunningGameStore);
        const realGetGameForPID = RunningGameStore.getGameForPID.bind(RunningGameStore);
        const mergedGames = [...realGames, fakeGame];

        RunningGameStore.getRunningGames = () => mergedGames;
        RunningGameStore.getGameForPID = (p) => (p === pid ? fakeGame : realGetGameForPID(p));

        const restoreStore = () => {
            RunningGameStore.getRunningGames = realGetRunningGames;
            RunningGameStore.getGameForPID = realGetGameForPID;
            try {
                FluxDispatcher.dispatch({
                    type: "RUNNING_GAMES_CHANGE",
                    removed: [fakeGame],
                    added: [],
                    games: realGames,
                });
            } catch (_) {}
        };
        cleanups.push(restoreStore);

        await sleepRandom(1000, 2200);
        FluxDispatcher.dispatch({
            type: "RUNNING_GAMES_CHANGE",
            removed: [],
            added: [fakeGame],
            games: mergedGames,
        });

        log(`[${name}] Đã giả lập game "${appData.name}" (${exeName}). Đang chờ heartbeat (${initialDone}/${secondsNeeded}s)...`);

        return await new Promise((resolve) => {
            const onHeartbeat = (data) => {
                if (aborted) {
                    cleanup();
                    resolve(false);
                    return;
                }
                if (data?.questId && data.questId !== quest.id) return;
                const isV1 = (quest.config?.configVersion ?? quest.config?.config_version) === 1;
                const progress = isV1
                    ? (data?.userStatus?.streamProgressSeconds || 0)
                    : Math.floor(
                          data?.userStatus?.progress?.[taskName]?.value ??
                              data?.userStatus?.progress?.PLAY_ON_DESKTOP?.value ??
                              0
                      );

                const pct = Math.min(100, Math.round((progress / secondsNeeded) * 100));
                log(`[${name}] Tiến độ chơi game: ${progress}/${secondsNeeded}s (${pct}%)`);

                if (progress >= secondsNeeded) {
                    log(`[${name}] Đã hoàn thành quest PLAY_ON_DESKTOP!`);
                    cleanup();
                    resolve(true);
                }
            };

            const cleanup = () => {
                FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onHeartbeat);
                restoreStore();
            };

            cleanups.push(() => {
                FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onHeartbeat);
            });
            FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onHeartbeat);
        });
    }

    async function handleStreamOnDesktop(quest, secondsNeeded, initialDone) {
        const name = getQuestName(quest);
        if (!isApp) {
            warn(`[${name}] STREAM_ON_DESKTOP chỉ hoạt động trên Discord Desktop App. Bỏ qua.`);
            return false;
        }

        const { appId, appName } = getAppInfo(quest, "STREAM_ON_DESKTOP");
        if (!appId) {
            warn(`[${name}] Không tìm thấy Application ID trong cấu hình quest. Bỏ qua.`);
            return false;
        }
        const pid = Math.floor(Math.random() * 30000) + 1000;

        const realGetStreamMeta = ApplicationStreamingStore.getStreamerActiveStreamMetadata.bind(ApplicationStreamingStore);
        ApplicationStreamingStore.getStreamerActiveStreamMetadata = () => ({
            id: appId,
            pid,
            sourceName: null,
        });

        const restoreStore = () => {
            ApplicationStreamingStore.getStreamerActiveStreamMetadata = realGetStreamMeta;
        };
        cleanups.push(restoreStore);

        log(`[${name}] Đã hook stream cho "${appName}". Hãy vào một Voice Channel bất kỳ (có thể tự stream màn hình/cửa sổ bất kỳ) để Discord gửi heartbeat (${initialDone}/${secondsNeeded}s)...`);

        return await new Promise((resolve) => {
            const onHeartbeat = (data) => {
                if (aborted) {
                    cleanup();
                    resolve(false);
                    return;
                }
                if (data?.questId && data.questId !== quest.id) return;
                const isV1 = (quest.config?.configVersion ?? quest.config?.config_version) === 1;
                const progress = isV1
                    ? (data?.userStatus?.streamProgressSeconds || 0)
                    : Math.floor(data?.userStatus?.progress?.STREAM_ON_DESKTOP?.value || 0);

                const pct = Math.min(100, Math.round((progress / secondsNeeded) * 100));
                log(`[${name}] Tiến độ stream: ${progress}/${secondsNeeded}s (${pct}%)`);

                if (progress >= secondsNeeded) {
                    log(`[${name}] Đã hoàn thành quest STREAM_ON_DESKTOP!`);
                    cleanup();
                    resolve(true);
                }
            };

            const cleanup = () => {
                FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onHeartbeat);
                restoreStore();
            };

            cleanups.push(() => {
                FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onHeartbeat);
            });
            FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onHeartbeat);
        });
    }

    async function handlePlayActivity(quest, secondsNeeded, initialDone) {
        const name = getQuestName(quest);
        const privateChannels = ChannelStore.getSortedPrivateChannels();
        let channelId = privateChannels?.[0]?.id;

        if (!channelId) {
            const guilds = Object.values(GuildChannelStore.getAllGuilds() || {});
            const voiceGuild = guilds.find((g) => g?.VOCAL?.length > 0);
            channelId = voiceGuild?.VOCAL?.[0]?.channel?.id;
        }

        if (!channelId) {
            err(`[${name}] Không tìm thấy kênh DM hoặc Voice Channel nào để gửi heartbeat PLAY_ACTIVITY.`);
            return false;
        }

        const streamKey = `call:${channelId}:1`;
        log(`[${name}] Bắt đầu gửi heartbeat PLAY_ACTIVITY trên channel ${channelId} (${initialDone}/${secondsNeeded}s)...`);

        while (!aborted) {
            try {
                const res = await api.post({
                    url: `/quests/${quest.id}/heartbeat`,
                    body: { stream_key: streamKey, terminal: false },
                });
                const progress = res?.body?.progress?.PLAY_ACTIVITY?.value || 0;
                const pct = Math.min(100, Math.round((progress / secondsNeeded) * 100));
                log(`[${name}] Tiến độ Activity: ${progress}/${secondsNeeded}s (${pct}%)`);

                if (progress >= secondsNeeded) {
                    await api.post({
                        url: `/quests/${quest.id}/heartbeat`,
                        body: { stream_key: streamKey, terminal: true },
                    });
                    log(`[${name}] Đã hoàn thành quest PLAY_ACTIVITY!`);
                    return true;
                }
            } catch (e) {
                warn(`[${name}] Lỗi gửi heartbeat PLAY_ACTIVITY:`, e?.status || e);
            }
            await sleepRandom(19500, 22000);
        }
        return false;
    }

    // Bắt đầu chạy batch đầu tiên

    // =========================================================================
    // 5. VÒNG LẶP CHÍNH + QUÉT LẠI 1 LƯỢT CUỐI
    // =========================================================================
    async function runBatch(quests) {
        for (const quest of quests) {
            if (aborted) break;
            attemptedIds.add(quest.id);

            try {
                const ok = await ensureEnrolled(quest);
                if (!ok) continue;

                const tc = getTaskConfig(quest);
                const taskName = SUPPORTED_TASKS.find((t) => tc.tasks[t] != null);
                if (!taskName) continue;

                const secondsNeeded = tc.tasks[taskName].target;
                const initialDone = quest.userStatus?.progress?.[taskName]?.value ?? 0;

                if (initialDone >= secondsNeeded) {
                    log(`[${getQuestName(quest)}] Đã đủ tiến độ (${initialDone}/${secondsNeeded}s).`);
                    continue;
                }

                if (taskName === "WATCH_VIDEO" || taskName === "WATCH_VIDEO_ON_MOBILE") {
                    await handleWatchVideo(quest, taskName, secondsNeeded, initialDone);
                } else if (taskName === "PLAY_ON_DESKTOP" || taskName === "PLAY_ON_DESKTOP_V2") {
                    await handlePlayOnDesktop(quest, taskName, secondsNeeded, initialDone);
                } else if (taskName === "STREAM_ON_DESKTOP") {
                    await handleStreamOnDesktop(quest, secondsNeeded, initialDone);
                } else if (taskName === "PLAY_ACTIVITY") {
                    await handlePlayActivity(quest, secondsNeeded, initialDone);
                }
            } catch (e) {
                err(`[${getQuestName(quest)}] Gặp lỗi khi xử lý quest, chuyển sang quest tiếp theo:`, e);
            }

            if (!aborted) {
                await sleepRandom(CONFIG.DELAY_BETWEEN_QUESTS_MIN_MS, CONFIG.DELAY_BETWEEN_QUESTS_MAX_MS);
            }
        }
    }

    await runBatch(allQuests);

    // Quét lại 1 lượt cuối từ API để không bỏ sót quest mới mở trong lúc chạy
    if (!aborted) {
        log("Đang quét lại 1 lượt cuối để kiểm tra quest mới hoặc bị sót...");
        try {
            const res = await api.get({ url: "/quests/@me" });
            const latestRaw = (res?.body?.quests || []).map(normalizeApiQuest);
            const leftover = filterAndSortQuests(
                latestRaw.length > 0 ? latestRaw : await getAllQuests(),
                attemptedIds
            );
            if (leftover.length > 0) {
                log(`Phát hiện thêm ${leftover.length} quest mới/chưa xử lý. Đang chạy nốt...`);
                await runBatch(leftover);
            } else {
                log("Không còn quest nào bị sót.");
            }
        } catch (e) {
            warn("Không thể quét lại lượt cuối:", e?.status || e);
        }
    }

    window.__questCompleterStop(true);
    log("Đã xử lý xong toàn bộ quest khả dụng!");
})();
