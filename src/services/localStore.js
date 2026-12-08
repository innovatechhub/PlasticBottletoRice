const now = () => new Date().toISOString();

const createId = (prefix) =>
  `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

const toNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const roundToThree = (value) => Math.round(value * 1000) / 1000;

const cloneDeep = (value) => JSON.parse(JSON.stringify(value));

const createEmptyLifetimeStats = () => ({
  recycledItemCount: 0,
  totalRecycledWeightKg: 0,
});

const buildLifetimeStats = (transactions = []) => {
  const perUser = new Map();
  let totalItemsRecycled = 0;
  let totalWeightRecycledKg = 0;

  transactions.forEach((transaction) => {
    if (transaction?.type !== "bottle") {
      return;
    }

    const bottleCount = Math.max(
      0,
      Math.floor(toNumber(transaction.bottleDelta ?? transaction.amount, 0))
    );
    const weightKg = Math.max(0, roundToThree(toNumber(transaction.kgDelta, 0)));

    totalItemsRecycled += bottleCount;
    totalWeightRecycledKg = roundToThree(totalWeightRecycledKg + weightKg);

    const current = perUser.get(transaction.userId) || createEmptyLifetimeStats();
    perUser.set(transaction.userId, {
      recycledItemCount: current.recycledItemCount + bottleCount,
      totalRecycledWeightKg: roundToThree(
        current.totalRecycledWeightKg + weightKg
      ),
    });
  });

  return {
    perUser,
    totalItemsRecycled,
    totalWeightRecycledKg,
  };
};

const seedState = () => ({
  users: [],
  transactions: [],
  notifications: [],
  system: {
    riceStock: 0,
    bottleStorage: 0,
    totalItemsRecycled: 0,
    totalWeightRecycledKg: 0,
    maxBottleCapacity: 500,
    kgPerBottle: 0.025,
    hardwareBins: {},
    bins: {
      bin_001: { assignedUserId: "", assignedUserName: "Unassigned" },
    },
  },
});

const sanitizeUser = (user) => {
  const { password, ...safeUser } = user;
  return safeUser;
};

const isNotificationForUser = (notification, user) => {
  if (!notification || !user) {
    return false;
  }

  if (notification.userId) {
    return notification.userId === user.id;
  }

  if (notification.targetRole === "all") {
    return true;
  }

  return notification.targetRole === user.role;
};

const toPublicState = (rawState) => {
  const snapshot = cloneDeep(rawState);
  snapshot.users = snapshot.users.map((user) => sanitizeUser(user));
  return snapshot;
};

const normalizeState = (candidateState) => {
  const base = seedState();
  const transactions = Array.isArray(candidateState?.transactions)
    ? candidateState.transactions.map((transaction) => ({
        id: transaction.id || createId("tx"),
        userId: transaction.userId || "",
        userName: transaction.userName || "Unknown",
        type: transaction.type || "system",
        amount: toNumber(transaction.amount, 0),
        kgDelta: roundToThree(toNumber(transaction.kgDelta, 0)),
        riceDeltaKg: roundToThree(toNumber(transaction.riceDeltaKg, 0)),
        bottleDelta: Math.max(
          0,
          Math.floor(
            toNumber(
              transaction.bottleDelta ??
                (transaction.type === "bottle" ? transaction.amount : 0),
              0
            )
          )
        ),
        details: transaction.details || "",
        status: transaction.status || "completed",
        timestamp: transaction.timestamp || now(),
        ...(transaction.declineReason ? { declineReason: String(transaction.declineReason) } : {}),
        ...(transaction.dispenseConfirmed ? { dispenseConfirmed: true } : {}),
      }))
    : base.transactions;
  const lifetimeStats = buildLifetimeStats(transactions);

  if (!candidateState || typeof candidateState !== "object") {
    return base;
  }

  const users = Array.isArray(candidateState.users)
    ? candidateState.users
        .map((user) => ({
          ...(lifetimeStats.perUser.get(user.id) || createEmptyLifetimeStats()),
          id: user.id || createId("user"),
          name: user.name || "Unnamed Household",
          email: String(user.email || "").toLowerCase(),
          username: String(user.username || "").toLowerCase(),
          role: user.role === "admin" ? "admin" : "user",
          barangay: String(user.barangay || "").trim(),
          weightKg: Math.max(
            0,
            roundToThree(toNumber(user.weightKg ?? user.points, 0))
          ),
          recycledItemCount: Math.max(
            0,
            Math.floor(
              toNumber(
                user.recycledItemCount,
                lifetimeStats.perUser.get(user.id)?.recycledItemCount ?? 0
              )
            )
          ),
          totalRecycledWeightKg: Math.max(
            0,
            roundToThree(
              toNumber(
                user.totalRecycledWeightKg,
                lifetimeStats.perUser.get(user.id)?.totalRecycledWeightKg ?? 0
              )
            )
          ),
          createdAt: user.createdAt || now(),
        }))
        .filter((user) => user.email)
    : base.users;

  return {
    users,
    transactions,
    notifications: Array.isArray(candidateState.notifications)
      ? candidateState.notifications
      : base.notifications,
    system: {
      ...base.system,
      ...(candidateState.system || {}),
      riceStock: Math.max(
        0,
        roundToThree(
          toNumber(candidateState.system?.riceStock, base.system.riceStock)
        )
      ),
      bottleStorage: Math.max(
        0,
        Math.floor(
          toNumber(candidateState.system?.bottleStorage, base.system.bottleStorage)
        )
      ),
      totalItemsRecycled: Math.max(
        0,
        Math.floor(
          toNumber(
            candidateState.system?.totalItemsRecycled,
            lifetimeStats.totalItemsRecycled
          )
        )
      ),
      totalWeightRecycledKg: Math.max(
        0,
        roundToThree(
          toNumber(
            candidateState.system?.totalWeightRecycledKg,
            lifetimeStats.totalWeightRecycledKg
          )
        )
      ),
      maxBottleCapacity: Math.max(
        1,
        Math.floor(
          toNumber(
            candidateState.system?.maxBottleCapacity,
            base.system.maxBottleCapacity
          )
        )
      ),
      kgPerBottle: Math.max(
        0.001,
        roundToThree(
          toNumber(candidateState.system?.kgPerBottle, base.system.kgPerBottle)
        )
      ),
    },
  };
};

let state = seedState();
const listeners = new Set();
const rawListeners = new Set();

const emit = () => {
  const snapshot = toPublicState(state);
  listeners.forEach((listener) => listener(snapshot));
  const rawSnapshot = cloneDeep(state);
  rawListeners.forEach((listener) => listener(rawSnapshot));
};

const getUserById = (userId) => state.users.find((user) => user.id === userId);

const appendNotification = ({
  title,
  message,
  targetRole = "all",
  userId = null,
  type = "info",
  // Extra fields that link the notification to a record, e.g. { transactionId, binId }.
  links = {},
}) => {
  const notification = {
    ...links,
    id: createId("notif"),
    title,
    message,
    targetRole,
    userId,
    type,
    createdAt: now(),
    readBy: [],
  };
  state.notifications.unshift(notification);
  return notification;
};

const appendTransaction = ({
  userId,
  userName,
  type,
  amount,
  kgDelta = 0,
  riceDeltaKg = 0,
  bottleDelta = 0,
  details = "",
  status = "completed",
}) => {
  const transaction = {
    id: createId("tx"),
    userId,
    userName,
    type,
    amount: toNumber(amount, 0),
    kgDelta: roundToThree(toNumber(kgDelta, 0)),
    riceDeltaKg: roundToThree(toNumber(riceDeltaKg, 0)),
    bottleDelta: Math.max(0, Math.floor(toNumber(bottleDelta, 0))),
    details,
    status,
    timestamp: now(),
  };
  state.transactions.unshift(transaction);
  return transaction;
};

const applyBottleCredit = (user, bottleCount, kgEarned) => {
  user.weightKg = roundToThree(user.weightKg + kgEarned);
  user.recycledItemCount = Math.max(
    0,
    Math.floor(toNumber(user.recycledItemCount, 0)) + bottleCount
  );
  user.totalRecycledWeightKg = roundToThree(
    toNumber(user.totalRecycledWeightKg, 0) + kgEarned
  );
  state.system.totalItemsRecycled = Math.max(
    0,
    Math.floor(toNumber(state.system.totalItemsRecycled, 0)) + bottleCount
  );
  state.system.totalWeightRecycledKg = roundToThree(
    toNumber(state.system.totalWeightRecycledKg, 0) + kgEarned
  );
};

export const dataStore = {
  subscribe(listener) {
    listeners.add(listener);
    listener(this.getState());
    return () => {
      listeners.delete(listener);
    };
  },

  subscribeRaw(listener) {
    rawListeners.add(listener);
    listener(this.getRawState());
    return () => {
      rawListeners.delete(listener);
    };
  },

  getState() {
    return toPublicState(state);
  },

  getRawState() {
    return cloneDeep(state);
  },

  replaceRawState(nextState) {
    state = normalizeState(nextState);
    emit();
    return {
      ok: true,
    };
  },

  // `payload.id` is the Firebase Auth uid of the resident's login.
  addUser(payload) {
    const id = String(payload.id || "").trim();
    const name = String(payload.name || "").trim();
    const email = String(payload.email || "").trim().toLowerCase();
    const username = String(payload.username || "").trim().toLowerCase();
    const barangay = String(payload.barangay || "").trim();

    if (!id || !name || !email || !barangay) {
      return {
        ok: false,
        error: "Name, username, and barangay are required.",
      };
    }

    const user = {
      id,
      name,
      email,
      username,
      role: "user",
      barangay,
      weightKg: 0,
      recycledItemCount: 0,
      totalRecycledWeightKg: 0,
      createdAt: now(),
    };

    state.users.push(user);
    appendNotification({
      title: "Resident Added",
      message: `${name} was added by admin.`,
      targetRole: "admin",
      type: "info",
    });

    emit();
    return {
      ok: true,
      user: sanitizeUser(user),
      rawUser: { ...user },
    };
  },

  updateUser(userId, updates) {
    const user = getUserById(userId);
    if (!user) {
      return {
        ok: false,
        error: "User not found.",
      };
    }

    if (typeof updates.name !== "undefined") {
      const name = String(updates.name).trim();
      if (!name) {
        return {
          ok: false,
          error: "Name cannot be empty.",
        };
      }
      user.name = name;
    }

    // Email and password belong to the Firebase Auth login and are not editable here.

    if (typeof updates.barangay !== "undefined") {
      const barangay = String(updates.barangay).trim();
      if (!barangay) {
        return {
          ok: false,
          error: "Barangay cannot be empty.",
        };
      }
      user.barangay = barangay;
    }

    if (typeof updates.weightKg !== "undefined") {
      user.weightKg = Math.max(
        0,
        roundToThree(toNumber(updates.weightKg, user.weightKg))
      );
    }

    emit();
    return {
      ok: true,
      user: sanitizeUser(user),
      rawUser: { ...user },
    };
  },

  deleteUser(userId) {
    const user = getUserById(userId);
    if (!user) {
      return {
        ok: false,
        error: "User not found.",
      };
    }

    if (user.role === "admin") {
      return {
        ok: false,
        error: "Admin account cannot be removed.",
      };
    }

    state.users = state.users.filter((item) => item.id !== userId);
    appendNotification({
      title: "Resident Removed",
      message: `${user.name}'s account was deleted.`,
      targetRole: "admin",
      type: "warning",
    });

    emit();
    return {
      ok: true,
      rawUser: { ...user },
    };
  },

  insertBottle(userId, bottleCount = 1) {
    const user = getUserById(userId);
    if (!user) {
      return {
        ok: false,
        error: "User not found.",
      };
    }

    const count = Math.max(1, Math.floor(toNumber(bottleCount, 1)));
    const kgEarned = roundToThree(
      count * toNumber(state.system.kgPerBottle, 0.025)
    );
    const previousStorage = state.system.bottleStorage;

    applyBottleCredit(user, count, kgEarned);
    state.system.bottleStorage = Math.max(0, previousStorage + count);

    appendTransaction({
      userId: user.id,
      userName: user.name,
      type: "bottle",
      amount: count,
      kgDelta: kgEarned,
      riceDeltaKg: 0,
      bottleDelta: count,
      details: `${count} bottle(s) inserted. +${kgEarned} kg credited.`,
    });

    appendNotification({
      title: "Bottle Recorded",
      message: `You earned ${kgEarned} kg from ${count} bottle(s).`,
      userId: user.id,
      type: "success",
    });

    if (
      previousStorage < state.system.maxBottleCapacity &&
      state.system.bottleStorage >= state.system.maxBottleCapacity
    ) {
      appendNotification({
        title: "Bottle Storage Full",
        message: "Bottle storage reached max capacity.",
        targetRole: "admin",
        type: "warning",
      });
    }

    emit();
    return {
      ok: true,
      kgEarned,
    };
  },

  insertBottleFromHardware(userId, weightKg, binId = "hardware") {
    const user = getUserById(userId);
    if (!user) {
      return { ok: false, error: "User not found." };
    }

    const kg = roundToThree(Math.max(0, toNumber(weightKg, 0)));
    if (kg === 0) {
      return { ok: false, error: "Invalid weight from hardware." };
    }

    const previousStorage = state.system.bottleStorage;
    applyBottleCredit(user, 1, kg);
    state.system.bottleStorage = previousStorage + 1;

    appendTransaction({
      userId: user.id,
      userName: user.name,
      type: "bottle",
      amount: 1,
      kgDelta: kg,
      riceDeltaKg: 0,
      bottleDelta: 1,
      details: `1 bottle via ${binId} — ${kg} kg credited.`,
    });

    appendNotification({
      title: "Bottle Recorded",
      message: `${kg} kg credited from bin ${binId}.`,
      userId: user.id,
      type: "success",
    });

    if (
      previousStorage < state.system.maxBottleCapacity &&
      state.system.bottleStorage >= state.system.maxBottleCapacity
    ) {
      appendNotification({
        title: "Bottle Storage Full",
        message: "Bottle storage reached max capacity.",
        targetRole: "admin",
        type: "warning",
      });
    }

    emit();
    return { ok: true, kgEarned: kg };
  },

  finalizeBottleSession(userId, bottleWeightsKg = [], binId = "hardware") {
    const user = getUserById(userId);
    if (!user) {
      return { ok: false, error: "User not found." };
    }

    const acceptedWeights = Array.isArray(bottleWeightsKg)
      ? bottleWeightsKg
          .map((weight) => roundToThree(Math.max(0, toNumber(weight, 0))))
          .filter((weight) => weight > 0)
      : [];

    const bottleCount = acceptedWeights.length;
    if (bottleCount === 0) {
      return { ok: false, error: "No accepted bottles to save." };
    }

    const totalKg = roundToThree(
      acceptedWeights.reduce((sum, weight) => sum + weight, 0)
    );
    const previousStorage = state.system.bottleStorage;

    applyBottleCredit(user, bottleCount, totalKg);
    state.system.bottleStorage = previousStorage + bottleCount;

    appendTransaction({
      userId: user.id,
      userName: user.name,
      type: "bottle",
      amount: bottleCount,
      kgDelta: totalKg,
      riceDeltaKg: 0,
      bottleDelta: bottleCount,
      details: `${bottleCount} bottle(s) via ${binId}. +${totalKg} kg credited on session save.`,
    });

    appendNotification({
      title: "Bottle Session Saved",
      message: `${bottleCount} bottle(s) worth ${totalKg} kg were added to your balance.`,
      userId: user.id,
      type: "success",
    });

    if (
      previousStorage < state.system.maxBottleCapacity &&
      state.system.bottleStorage >= state.system.maxBottleCapacity
    ) {
      appendNotification({
        title: "Bottle Storage Full",
        message: "Bottle storage reached max capacity.",
        targetRole: "admin",
        type: "warning",
      });
    }

    emit();
    return { ok: true, kgEarned: totalKg, bottleCount };
  },

  updateBinAssignment(binId, userId, userName) {
    if (!state.system.bins) state.system.bins = {};
    state.system.bins[binId] = { assignedUserId: userId, assignedUserName: userName };
    emit();
    return { ok: true };
  },

  addBin(binId, userId = "", userName = "", location = "") {
    const trimmedBinId = String(binId || "").trim();
    if (!trimmedBinId) {
      return { ok: false, error: "Bin ID is required." };
    }

    if (!state.system.bins) state.system.bins = {};
    if (state.system.bins[trimmedBinId]) {
      return { ok: false, error: `A bin called ${trimmedBinId} already exists.` };
    }

    let assignedUserId = "";
    let assignedUserName = "Unassigned";
    if (userId) {
      const user = getUserById(userId);
      if (!user) {
        return { ok: false, error: "The selected resident was not found." };
      }
      assignedUserId = user.id;
      assignedUserName = userName || user.name;
    }

    const place = String(location || "").trim();
    state.system.bins[trimmedBinId] = {
      assignedUserId,
      assignedUserName,
      ...(place ? { location: place } : {}),
    };
    emit();
    return { ok: true };
  },

  // Location and assigned resident of an existing bin. Its ID never changes.
  updateBin(binId, { location = "", userId = "" } = {}) {
    const bin = state.system.bins?.[binId];
    if (!bin) {
      return { ok: false, error: "That bin no longer exists." };
    }
    let assignedUserId = "";
    let assignedUserName = "Unassigned";
    if (userId) {
      const user = getUserById(userId);
      if (!user) {
        return { ok: false, error: "The selected resident was not found." };
      }
      assignedUserId = user.id;
      assignedUserName = user.name;
    }
    const place = String(location || "").trim();
    const { location: _oldLocation, ...rest } = bin;
    state.system.bins[binId] = {
      ...rest,
      assignedUserId,
      assignedUserName,
      ...(place ? { location: place } : {}),
    };
    emit();
    return { ok: true };
  },

  // Unregisters a bin so residents can no longer pick it. Its history stays in the log.
  removeBin(binId) {
    if (!state.system.bins?.[binId]) {
      return { ok: false, error: "That bin no longer exists." };
    }
    const { [binId]: _removed, ...rest } = state.system.bins;
    state.system.bins = rest;
    emit();
    return { ok: true };
  },

  redeemRice(userId, kgToRedeem) {
    const user = getUserById(userId);
    if (!user) {
      return {
        ok: false,
        error: "User not found.",
      };
    }

    const riceKg = roundToThree(Math.max(0.001, toNumber(kgToRedeem, 0)));

    if (user.weightKg < riceKg) {
      return {
        ok: false,
        error: "Not enough kg balance for this redemption.",
      };
    }

    if (riceKg > 25) {
      appendNotification({
        title: "Large Redemption Request",
        message: `${user.name} is redeeming ${riceKg} kg — please assist collecting rice at the bin.`,
        targetRole: "admin",
        type: "warning",
      });
      appendNotification({
        title: "Large Redemption",
        message: `Your redemption of ${riceKg} kg exceeds 25 kg — an admin has been notified to assist.`,
        userId: user.id,
        type: "info",
      });
    }

    const previousRice = state.system.riceStock;
    if (previousRice < riceKg) {
      appendNotification({
        title: "Rice Stock Insufficient",
        message: `Only ${previousRice} kg of rice available; ${riceKg} kg was requested. Dispenser may run short.`,
        targetRole: "admin",
        type: "warning",
      });
    }

    user.weightKg = roundToThree(user.weightKg - riceKg);
    // Allow redemption to proceed for dispenser/servo testing even when stock is depleted.
    state.system.riceStock = Math.max(
      0,
      roundToThree(state.system.riceStock - riceKg)
    );

    const transaction = appendTransaction({
      userId: user.id,
      userName: user.name,
      type: "redeem",
      amount: riceKg,
      kgDelta: -riceKg,
      riceDeltaKg: -riceKg,
      bottleDelta: 0,
      details: `${riceKg} kg plastic redeemed for ${riceKg} kg rice.`,
    });

    appendNotification({
      title: "Redemption Successful",
      message: `You redeemed ${riceKg} kg of plastic for ${riceKg} kg of rice.`,
      userId: user.id,
      type: "success",
    });

    if (previousRice > 0 && state.system.riceStock <= 0) {
      appendNotification({
        title: "Out of Rice",
        message: "Rice stock reached zero. Restock is required.",
        targetRole: "all",
        type: "warning",
      });
    }

    emit();
    return {
      ok: true,
      riceKg,
      transactionId: transaction.id,
    };
  },

  // A resident's app tells the admins that the bin never confirmed a dispense.
  // Residents can't change transactions, so this is a notification that points at it.
  reportUnconfirmedDispense({ transactionId, binId, reason = "" }) {
    const transaction = state.transactions.find((item) => item.id === transactionId);
    if (!transaction) {
      return { ok: false, error: "Transaction not found." };
    }
    const riceKg = Math.abs(toNumber(transaction.riceDeltaKg, 0));
    appendNotification({
      title: "Rice Not Confirmed",
      message: `${transaction.userName}'s ${riceKg} kg at ${binId} was not confirmed by the bin.${
        reason ? ` ${reason}` : ""
      } Refund it in Logs if no rice came out.`,
      targetRole: "admin",
      type: "dispense",
      links: { transactionId, binId, residentName: transaction.userName },
    });
    emit();
    return { ok: true };
  },

  // The admin checked with the resident: the rice did come out, so no refund is due.
  confirmDispense(transactionId) {
    const transaction = state.transactions.find((item) => item.id === transactionId);
    if (!transaction || transaction.type !== "redeem") {
      return { ok: false, error: "Transaction not found." };
    }
    transaction.dispenseConfirmed = true;
    emit();
    return { ok: true };
  },

  // Changes a resident's balance and records why in the log, so the balance and the
  // log keep agreeing. With applyToBalance false, only the log entry is added: used
  // to record an earlier hand edit that the log never saw.
  adjustBalance(userId, { deltaKg, reason, applyToBalance = true }) {
    const user = getUserById(userId);
    if (!user || user.role !== "user") {
      return { ok: false, error: "Resident not found." };
    }
    const delta = roundToThree(toNumber(deltaKg, 0));
    const why = String(reason || "").trim();
    if (delta === 0) {
      return { ok: false, error: "Enter an amount other than zero." };
    }
    if (!why) {
      return { ok: false, error: "Add a reason. Residents see it in their history." };
    }
    if (applyToBalance && user.weightKg + delta < 0) {
      return {
        ok: false,
        error: `The balance can't go below zero. The most you can remove is ${user.weightKg} kg.`,
      };
    }
    if (applyToBalance) {
      user.weightKg = roundToThree(user.weightKg + delta);
    }
    appendTransaction({
      userId: user.id,
      userName: user.name,
      type: "adjust",
      amount: Math.abs(delta),
      kgDelta: delta,
      details: why,
    });
    appendNotification({
      title: "Balance Adjusted",
      message: `Your balance was ${delta > 0 ? "increased" : "reduced"} by ${Math.abs(delta)} kg: ${why}`,
      userId: user.id,
      type: "info",
    });
    emit();
    return { ok: true, user: sanitizeUser(user) };
  },

  declineRedemption(transactionId, reason = "") {
    const transaction = state.transactions.find(
      (item) => item.id === transactionId
    );

    if (!transaction) {
      return { ok: false, error: "Transaction not found." };
    }

    if (transaction.type !== "redeem") {
      return { ok: false, error: "Only redemptions can be declined." };
    }

    if (transaction.status === "declined") {
      return { ok: false, error: "This redemption is already declined." };
    }

    const user = getUserById(transaction.userId);
    const refundKg = Math.abs(toNumber(transaction.kgDelta, 0));
    const refundRiceKg = Math.abs(toNumber(transaction.riceDeltaKg, 0));

    if (user) {
      user.weightKg = roundToThree(user.weightKg + refundKg);
    }
    state.system.riceStock = roundToThree(state.system.riceStock + refundRiceKg);

    transaction.status = "declined";
    const why = String(reason || "").trim();
    if (why) transaction.declineReason = why;

    appendNotification({
      title: "Redemption Declined",
      message: `Your redemption of ${refundRiceKg} kg was declined and refunded to your balance.${
        why ? ` Reason: ${why}` : ""
      }`,
      userId: transaction.userId,
      type: "warning",
    });

    emit();
    return { ok: true };
  },

  updateSystemConfig(updates) {
    const nextConfig = {
      kgPerBottle: toNumber(updates.kgPerBottle, state.system.kgPerBottle),
      maxBottleCapacity: Math.max(
        1,
        Math.floor(
          toNumber(updates.maxBottleCapacity, state.system.maxBottleCapacity)
        )
      ),
    };

    if (nextConfig.kgPerBottle <= 0) {
      return {
        ok: false,
        error: "Configuration values must be greater than zero.",
      };
    }

    state.system = {
      ...state.system,
      ...nextConfig,
    };

    appendTransaction({
      userId: "system",
      userName: "System",
      type: "system",
      amount: 0,
      details: "System configuration updated: kg per bottle and max bottle capacity.",
    });

    emit();
    return {
      ok: true,
    };
  },

  restockRice(amountKg) {
    const amount = roundToThree(toNumber(amountKg, 0));
    if (amount <= 0) {
      return {
        ok: false,
        error: "Restock amount must be greater than zero.",
      };
    }

    const previousStock = state.system.riceStock;
    state.system.riceStock = roundToThree(state.system.riceStock + amount);

    appendTransaction({
      userId: "system",
      userName: "System",
      type: "system",
      amount,
      kgDelta: 0,
      riceDeltaKg: amount,
      bottleDelta: 0,
      details: `Rice restocked by ${amount} kg.`,
    });

    appendNotification({
      title: "Rice Restocked",
      message: `${amount} kg of rice was added to storage.`,
      targetRole: "all",
      type: "info",
    });

    if (previousStock <= 0 && state.system.riceStock > 0) {
      appendNotification({
        title: "Rice Available",
        message: "Rice stock is available again — you can now redeem.",
        targetRole: "user",
        type: "success",
      });
    }

    emit();
    return {
      ok: true,
    };
  },

  clearBottleStorage() {
    state.system.bottleStorage = 0;

    appendTransaction({
      userId: "system",
      userName: "System",
      type: "system",
      amount: 0,
      kgDelta: 0,
      riceDeltaKg: 0,
      bottleDelta: 0,
      details: "Bottle storage cleared by admin.",
    });

    appendNotification({
      title: "Bottle Storage Cleared",
      message: "Bottle storage level has been reset to zero.",
      targetRole: "admin",
      type: "info",
    });

    emit();
    return {
      ok: true,
    };
  },

  sendManualNotification(payload) {
    const title = String(payload.title || "").trim();
    const message = String(payload.message || "").trim();
    const targetRole = payload.targetRole || "all";
    const userId = payload.userId || null;

    if (!title || !message) {
      return {
        ok: false,
        error: "Notification title and message are required.",
      };
    }

    if (targetRole === "user" && !userId) {
      return {
        ok: false,
        error: "Select a household user when target is specific user.",
      };
    }

    appendNotification({
      title,
      message,
      targetRole: targetRole === "user" ? "user" : targetRole,
      userId: targetRole === "user" ? userId : null,
      type: "info",
    });

    emit();
    return {
      ok: true,
    };
  },

  markNotificationRead(notificationId, userId) {
    const notification = state.notifications.find(
      (item) => item.id === notificationId
    );
    if (!notification || !userId) {
      return {
        ok: false,
      };
    }

    if (notification.readBy.includes(userId)) {
      return {
        ok: true,
      };
    }

    notification.readBy.push(userId);
    emit();
    return {
      ok: true,
    };
  },

  markAllNotificationsRead(user) {
    if (!user) {
      return {
        ok: false,
      };
    }

    let changed = false;
    state.notifications.forEach((notification) => {
      if (
        isNotificationForUser(notification, user) &&
        !notification.readBy.includes(user.id)
      ) {
        notification.readBy.push(user.id);
        changed = true;
      }
    });

    if (changed) {
      emit();
    }

    return {
      ok: true,
    };
  },
};

export { isNotificationForUser, normalizeState };
