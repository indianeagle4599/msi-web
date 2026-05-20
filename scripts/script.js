/**
 * Steel Calculator
 * Minimal, modular, and optimized
 */

// =============================
// Data Configuration
// =============================
const STEEL_DATA = [
    { size: '8mm', weightPerRod: 4.52, weightPerBundle: 45.20 },
    { size: '10mm', weightPerRod: 6.985, weightPerBundle: 48.90 },
    { size: '12mm', weightPerRod: 10.20, weightPerBundle: 51.00 },
    { size: '16mm', weightPerRod: 18.33, weightPerBundle: 55.00 },
    { size: '20mm', weightPerRod: 29.15, weightPerBundle: 58.30 },
    { size: '25mm', weightPerRod: 45.50, weightPerBundle: 45.50 },
    { size: '32mm', weightPerRod: 75.90, weightPerBundle: 75.90 }
];

const MAX_ESTIMATES = 6;
const ESTIMATE_COOKIE_KEY = 'steelEstimateQuickSaves';
const DEFAULT_PRICE = 71.62;
const isAppleDevice = /Mac|iPhone|iPad/.test(navigator.userAgent);
const META_KEY_LABEL = isAppleDevice ? '⌘' : 'Ctrl';
let persistTimer = null;
let draftTimer = null;
let draftUpdateSuspended = false;

// =============================
// State Manager
// =============================
class StateManager {
    constructor() {
        this.state = {
            values: {},
            pricePerKg: DEFAULT_PRICE,
            productName: '',
            savedEstimates: [],
            draftSnapshot: null
        };
        this.loadFromStorage();
    }

    get(key) {
        return this.state[key];
    }

    set(key, value) {
        this.state[key] = value;
        this.saveToStorage();
    }

    update(key, updater) {
        this.state[key] = updater(this.state[key]);
        this.saveToStorage();
    }

    loadFromStorage() {
        try {
            const saved = localStorage.getItem('steelCalculatorState');
            if (saved) {
                const parsed = JSON.parse(saved);
                Object.assign(this.state, parsed);
                delete this.state.inputs; // legacy cleanup
            }
        } catch (e) {
            console.warn('Failed to load state from localStorage:', e);
        }
    }

    saveToStorage() {
        try {
            localStorage.setItem('steelCalculatorState', JSON.stringify(this.state));
        } catch (e) {
            console.warn('Failed to save state to localStorage:', e);
        }
    }
}

const stateManager = new StateManager();
const state = stateManager.state; // For backward compatibility
const inputRefs = {};

const estimateCookieStore = {
    load() {
        const cookies = document.cookie.split(';').map(entry => entry.trim());
        const raw = cookies.find(entry => entry.startsWith(`${ESTIMATE_COOKIE_KEY}=`));
        if (!raw) return [];
        try {
            return JSON.parse(decodeURIComponent(raw.split('=')[1])) || [];
        } catch (e) {
            console.warn('Failed to parse estimate cookie', e);
            return [];
        }
    },
    save(data) {
        try {
            const serialized = encodeURIComponent(JSON.stringify(data));
            const maxAge = 30 * 24 * 60 * 60; // 30 days
            document.cookie = `${ESTIMATE_COOKIE_KEY}=${serialized};path=/;max-age=${maxAge}`;
        } catch (e) {
            console.warn('Failed to persist estimate cookie', e);
        }
    },
    clear() {
        document.cookie = `${ESTIMATE_COOKIE_KEY}=;max-age=0;path=/`;
    }
};

function persistState() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
        try {
            stateManager.saveToStorage();
        } catch (e) {
            console.warn('Failed to persist state', e);
        }
    }, 200);
}

function persistEstimatesCookie() {
    const payload = {
        saves: (state.savedEstimates || []).slice(0, MAX_ESTIMATES),
        draft: state.draftSnapshot || null
    };
    if (!payload.saves.length && !payload.draft) {
        estimateCookieStore.clear();
        return;
    }
    estimateCookieStore.save(payload);
}

function hydrateEstimatesFromCookie() {
    const cookiePayload = estimateCookieStore.load();
    if (!cookiePayload) return;
    let cookieSaves = [];
    let draft = null;
    if (Array.isArray(cookiePayload)) {
        cookieSaves = cookiePayload;
    } else if (typeof cookiePayload === 'object') {
        cookieSaves = Array.isArray(cookiePayload.saves) ? cookiePayload.saves : [];
        draft = cookiePayload.draft || null;
    }
    if (draft) {
        if (!draft.id) draft.id = 'draft';
        state.draftSnapshot = draft;
    }
    if (cookieSaves.length) {
        const merged = dedupeEstimates([
            ...cookieSaves,
            ...(Array.isArray(state.savedEstimates) ? state.savedEstimates : [])
        ]);
        state.savedEstimates = merged.slice(0, MAX_ESTIMATES);
    }
    if (cookieSaves.length || draft) {
        persistState();
    }
}

function dedupeEstimates(list) {
    const seen = new Set();
    return list.filter(item => {
        if (!item || !item.id) return false;
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
    });
}

function escapeHtml(str = '') {
    return String(str ?? '').replace(/[&<>"']/g, (char) => {
        switch (char) {
            case '&':
                return '&amp;';
            case '<':
                return '&lt;';
            case '>':
                return '&gt;';
            case '"':
                return '&quot;';
            case '\'':
                return '&#39;';
            default:
                return char;
        }
    });
}

function ensureSizeState(size) {
    let entry = state.values[size];
    if (typeof entry === 'number') {
        entry = { rods: entry, bundles: 0 };
    }
    if (!entry || typeof entry !== 'object') {
        entry = { rods: 0, bundles: 0 };
    }
    if (typeof entry.rods !== 'number') entry.rods = 0;
    if (typeof entry.bundles !== 'number') entry.bundles = 0;
    state.values[size] = entry;
    return entry;
}

function buildSnapshotPayload() {
    const valuesClone = {};
    const productName = (state.productName || '').trim();
    STEEL_DATA.forEach(({ size }) => {
        const entry = ensureSizeState(size);
        valuesClone[size] = { ...entry };
    });
    const totalWeight = calculateTotal();
    const totalPrice = calculateTotalPrice(totalWeight);
    return {
        values: valuesClone,
        pricePerKg: state.pricePerKg,
        productName,
        totals: {
            weight: totalWeight,
            price: totalPrice
        }
    };
}

function hasMeaningfulFormData() {
    const hasQuantity = STEEL_DATA.some(({ size }) => {
        const entry = ensureSizeState(size);
        return (entry.rods || 0) > 0 || (entry.bundles || 0) > 0;
    });
    const priceChanged = Number(state.pricePerKg || 0) !== DEFAULT_PRICE;
    const hasProduct = Boolean((state.productName || '').trim());
    return hasQuantity || priceChanged || hasProduct;
}

function scheduleDraftUpdate(forceClear = false) {
    if (forceClear) {
        updateDraftSnapshot(true);
        return;
    }
    clearTimeout(draftTimer);
    draftTimer = setTimeout(updateDraftSnapshot, 350);
}

function updateDraftSnapshot(forceClear = false) {
    if (forceClear || !hasMeaningfulFormData()) {
        if (state.draftSnapshot) {
            state.draftSnapshot = null;
            persistState();
            persistEstimatesCookie();
            renderSavedEstimates();
        }
        return;
    }
    state.draftSnapshot = {
        id: 'draft',
        name: 'Session Draft',
        timestamp: Date.now(),
        ...buildSnapshotPayload()
    };
    persistState();
    persistEstimatesCookie();
    renderSavedEstimates();
}

function isTypingField(element) {
    if (!element) return false;
    if (element.isContentEditable) return true;
    const tagName = element.tagName;
    if (tagName === 'TEXTAREA') return true;
    if (tagName === 'INPUT') {
        const type = (element.type || '').toLowerCase();
        const nonTypingTypes = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'color', 'range', 'file']);
        return !nonTypingTypes.has(type);
    }
    return false;
}

// =============================
// DOM Elements
// =============================
const elements = {
    formGrid: document.getElementById('formGrid'),
    form: document.getElementById('calculatorForm'),
    totalWeight: document.getElementById('totalWeight'),
    totalPrice: document.getElementById('totalPrice'),
    helpBtn: document.getElementById('helpBtn'),
    modal: document.getElementById('shortcutsModal'),
    modalClose: document.getElementById('modalClose'),
    dataInfoBtn: document.getElementById('dataNoticeBtn'),
    dataModal: document.getElementById('dataModal'),
    dataModalClose: document.getElementById('dataModalClose'),
    estimatesList: document.getElementById('estimatesList'),
    saveEstimateBtn: document.getElementById('saveEstimateBtn'),
    clearEstimatesBtn: document.getElementById('clearEstimatesBtn'),
    estimateNameInput: document.getElementById('estimateName'),
    resetBtn: document.querySelector('.btn-reset')
};

// =============================
// Initialization
// =============================
function init() {
    if (!Array.isArray(state.savedEstimates)) {
        state.savedEstimates = [];
    }
    if (typeof state.productName !== 'string') {
        state.productName = '';
    }
    if (state.draftSnapshot && typeof state.draftSnapshot !== 'object') {
        state.draftSnapshot = null;
    }
    if (state.draftSnapshot && !state.draftSnapshot.id) {
        state.draftSnapshot.id = 'draft';
    }
    hydrateEstimatesFromCookie();

    // Initialize value containers for each thickness if not already set
    STEEL_DATA.forEach(data => {
        ensureSizeState(data.size);
    });
    renderFormFields();
    setupEventListeners();
    attachHelpListeners();
    cacheInputElements();
    setupEstimateControls();
    updateShortcutHints();
    renderSavedEstimates();
    updateResults();
}

// =============================
// UI Rendering
// =============================
function renderFormFields() {
    elements.formGrid.innerHTML = '';

    STEEL_DATA.forEach((data, index) => {
        const quantity = ensureSizeState(data.size);
        const group = document.createElement('div');
        group.className = 'form-group';
        group.innerHTML = `
            <div class="input-header">
                <label for="input-${index}">${data.size}:</label>
            </div>
            <div class="dual-input-row">
                <div class="dual-input-field">
                    <span class="dual-label">Rods</span>
                    <input
                        type="text"
                        id="input-${index}-rods"
                        class="calculator-input"
                        placeholder="0"
                        data-size="${data.size}"
                        data-kind="rods"
                        data-index="${index}"
                        inputmode="decimal"
                        value="${quantity.rods ? formatIndianNumber(quantity.rods, 0) : ''}"
                    >
                </div>
                <div class="dual-input-field">
                    <span class="dual-label">Bundles</span>
                    <input
                        type="text"
                        id="input-${index}-bundles"
                        class="calculator-input"
                        placeholder="0"
                        data-size="${data.size}"
                        data-kind="bundles"
                        data-index="${index}"
                        inputmode="decimal"
                        value="${quantity.bundles ? formatIndianNumber(quantity.bundles, 0) : ''}"
                    >
                </div>
            </div>
            <div class="result">
                <span class="result-label">Estimated Weight</span>
                <span class="result-value" data-size="${data.size}">0</span>
                <span class="unit">kg</span>
            </div>
        `;
        elements.formGrid.appendChild(group);
    });

    const priceGroup = document.createElement('div');
    priceGroup.className = 'form-group form-group--full';
    priceGroup.innerHTML = `
        <label for="pricePerKg">Price per kg:</label>
        <input
            type="text"
            id="pricePerKg"
            class="calculator-input"
            placeholder="0"
            inputmode="decimal"
            value="${formatIndianPrice(state.pricePerKg)}"
        >
    `;
    elements.formGrid.appendChild(priceGroup);

    const productGroup = document.createElement('div');
    productGroup.className = 'form-group form-group--full';
    productGroup.innerHTML = `
        <label for="productName">Product name:</label>
        <input
            type="text"
            id="productName"
            class="calculator-input"
            placeholder="e.g., TMT Fe500"
            maxlength="60"
            value="${escapeHtml(state.productName || '')}"
        >
    `;
    elements.formGrid.appendChild(productGroup);
}

// =============================
// Calculator
// =============================
function calculateWeight(size) {
    const data = STEEL_DATA.find(d => d.size === size);
    const quantity = ensureSizeState(size);
    const rodsWeight = (quantity.rods || 0) * data.weightPerRod;
    const bundlesWeight = (quantity.bundles || 0) * data.weightPerBundle;
    return Math.round((rodsWeight + bundlesWeight) * 10) / 10;
}

function calculateTotal() {
    const total = STEEL_DATA.reduce((sum, data) => sum + calculateWeight(data.size), 0);
    return Math.round(total * 10) / 10;
}

function calculateTotalPrice(weight = calculateTotal()) {
    return Math.round(weight * state.pricePerKg * 100) / 100;
}

function formatIndianNumber(value, decimals = 1) {
    if (isNaN(value) || value === null || value === undefined) return '0';
    const fixed = Number(value).toFixed(decimals);
    const [integerPart, decimalPart] = fixed.split('.');

    const lastThree = integerPart.slice(-3);
    let otherDigits = integerPart.slice(0, -3);
    if (otherDigits !== '') {
        otherDigits = otherDigits.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    }

    const formattedInt = otherDigits ? `${otherDigits},${lastThree}` : lastThree;
    return decimalPart ? `${formattedInt}.${decimalPart}` : formattedInt;
}

function formatIndianPrice(value) {
    if (isNaN(value) || value === null || value === undefined) return '0.00';
    const fixed = Number(value).toFixed(2);
    const [integerPart, decimalPart] = fixed.split('.');
    const lastThree = integerPart.slice(-3);
    const rest = integerPart.slice(0, -3);
    const formatted = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree : lastThree;
    return `${formatted}.${decimalPart}`;
}

function updateResults() {
    STEEL_DATA.forEach(data => {
        const weight = calculateWeight(data.size);
        const element = document.querySelector(`.result-value[data-size="${data.size}"]`);
        if (element) {
            element.textContent = formatIndianNumber(weight, 1);
            animateUpdate(element);
        }
    });

    const total = calculateTotal();
    elements.totalWeight.textContent = formatIndianNumber(total, 1);
    animateUpdate(elements.totalWeight.parentElement);

    const totalPrice = calculateTotalPrice(total);
    elements.totalPrice.textContent = formatIndianPrice(totalPrice);
    animateUpdate(elements.totalPrice.parentElement);
}

function animateUpdate(element) {
    if (!element) return;
    element.classList.remove('update-pulse');
    void element.offsetWidth;
    element.classList.add('update-pulse');
}

// =============================
// Event Listeners
// =============================
function setupEventListeners() {
    elements.form.addEventListener('reset', () => {
        // Reset to initial state
        STEEL_DATA.forEach(data => {
            state.values[data.size] = { rods: 0, bundles: 0 };
        });
        state.pricePerKg = DEFAULT_PRICE;
        state.productName = '';
        renderFormFields();
        cacheInputElements();
        setupInputListeners();
        updateResults();
        persistState();
        scheduleDraftUpdate(true);
    });
    elements.form.addEventListener('submit', e => e.preventDefault());
    setupInputListeners();
}

function setupInputListeners() {
    document.querySelectorAll('.calculator-input').forEach(input => {
        input.addEventListener('input', (e) => {
            const size = e.target.dataset.size;
            const raw = e.target.value.replace(/,/g, '');
            if (size) {
                const entry = ensureSizeState(size);
                const kind = e.target.dataset.kind;
                const num = parseFloat(raw) || 0;
                if (kind === 'rods') {
                    entry.rods = num;
                } else if (kind === 'bundles') {
                    entry.bundles = num;
                }
            } else if (e.target.id === 'pricePerKg') {
                const num = parseFloat(raw) || 0;
                state.pricePerKg = num;
            } else if (e.target.id === 'productName') {
                state.productName = e.target.value;
            }
            updateResults();
            persistState();
            if (!draftUpdateSuspended) {
                scheduleDraftUpdate();
            }
        });

        input.addEventListener('focus', (e) => {
            const size = e.target.dataset.size;
            if (size) {
                const entry = ensureSizeState(size);
                const kind = e.target.dataset.kind;
                if (kind === 'rods') {
                    e.target.value = entry.rods ? entry.rods.toString() : '';
                } else if (kind === 'bundles') {
                    e.target.value = entry.bundles ? entry.bundles.toString() : '';
                }
            } else if (e.target.id === 'pricePerKg') {
                e.target.value = state.pricePerKg.toString();
            } else if (e.target.id === 'productName') {
                e.target.value = state.productName;
            }
        });

        input.addEventListener('blur', (e) => {
            const size = e.target.dataset.size;
            if (size) {
                const entry = ensureSizeState(size);
                const kind = e.target.dataset.kind;
                if (kind === 'rods') {
                    e.target.value = entry.rods ? formatIndianNumber(entry.rods, 0) : '';
                } else if (kind === 'bundles') {
                    e.target.value = entry.bundles ? formatIndianNumber(entry.bundles, 0) : '';
                }
            } else if (e.target.id === 'pricePerKg') {
                e.target.value = formatIndianPrice(state.pricePerKg);
            } else if (e.target.id === 'productName') {
                e.target.value = state.productName.trim();
                state.productName = e.target.value;
            }
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.target.blur();
            }
        });
    });
}

// =============================
// Keyboard Shortcuts
// =============================
function cacheInputElements() {
    Object.keys(inputRefs).forEach(key => delete inputRefs[key]);
    STEEL_DATA.forEach((data, index) => {
        inputRefs[index] = document.getElementById(`input-${index}-rods`);
    });
}

function updateShortcutHints() {
    const saveLabel = `${META_KEY_LABEL} + S`;
    const resetLabel = `${META_KEY_LABEL} + R`;
    document.querySelectorAll('[data-shortcut-label="save"]').forEach(node => {
        node.textContent = saveLabel;
    });
    document.querySelectorAll('[data-shortcut-label="reset"]').forEach(node => {
        node.textContent = resetLabel;
    });
    if (elements.saveEstimateBtn) {
        elements.saveEstimateBtn.title = `Quick save current estimate (${saveLabel})`;
    }
    if (elements.resetBtn) {
        elements.resetBtn.title = `Reset all fields (${resetLabel})`;
    }
}

// =============================
// Quick Estimate Manager
// =============================
function setupEstimateControls() {
    if (elements.saveEstimateBtn) {
        elements.saveEstimateBtn.addEventListener('click', () => {
            handleEstimateSave();
        });
    }

    if (elements.clearEstimatesBtn) {
        elements.clearEstimatesBtn.addEventListener('click', () => {
            state.savedEstimates = [];
            persistState();
            persistEstimatesCookie();
            renderSavedEstimates();
        });
    }

    if (elements.estimatesList) {
        elements.estimatesList.addEventListener('click', (event) => {
            const button = event.target.closest('[data-estimate-action]');
            if (!button) return;
            const { estimateId, estimateAction } = button.dataset;
            if (!estimateId) return;
            if (estimateAction === 'load') {
                if (estimateId === 'draft') {
                    applySnapshot(state.draftSnapshot);
                } else {
                    applySavedEstimate(estimateId);
                }
            } else if (estimateAction === 'delete') {
                deleteEstimate(estimateId);
            }
        });
    }
}

function handleEstimateSave() {
    const input = elements.estimateNameInput;
    const providedName = input ? input.value.trim() : '';
    const name = providedName || getDefaultEstimateName();
    const snapshot = buildEstimateSnapshot(name);
    const normalizedName = name.toLowerCase();
    const currentList = Array.isArray(state.savedEstimates)
        ? state.savedEstimates.filter(item => item.name?.toLowerCase() !== normalizedName)
        : [];
    state.savedEstimates = [snapshot, ...currentList].slice(0, MAX_ESTIMATES);
    if (input) {
        input.value = '';
    }
    persistState();
    persistEstimatesCookie();
    renderSavedEstimates();
    updateDraftSnapshot();
}

function buildEstimateSnapshot(name) {
    return {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        name,
        timestamp: Date.now(),
        ...buildSnapshotPayload()
    };
}

function getDefaultEstimateName() {
    return `Customer ${((state.savedEstimates || []).length % MAX_ESTIMATES) + 1}`;
}

function renderSavedEstimates() {
    if (!elements.estimatesList) return;
    const list = elements.estimatesList;
    const estimates = Array.isArray(state.savedEstimates) ? state.savedEstimates : [];
    if (elements.clearEstimatesBtn) {
        elements.clearEstimatesBtn.disabled = estimates.length === 0;
    }
    const entries = [];
    if (state.draftSnapshot) {
        entries.push({ ...state.draftSnapshot, isDraft: true });
    }
    entries.push(...estimates);
    if (!entries.length) {
        list.innerHTML = `
            <div class="estimates-empty">
                <p>No saved estimates yet.</p>
                <p class="muted">Enter a customer or project name and tap Quick Save.</p>
            </div>
        `;
        return;
    }

    list.innerHTML = '';
    entries.forEach((estimate) => {
        const displayName = escapeHtml(estimate.name || (estimate.isDraft ? 'Auto Draft' : ''));
        const tag = estimate.isDraft ? '<span class="chip-tag">Draft</span>' : '';
        const card = document.createElement('article');
        card.className = `estimate-chip${estimate.isDraft ? ' estimate-chip--draft' : ''}`;
        const actionLabel = estimate.isDraft ? 'Resume' : 'Load';
        card.innerHTML = `
            <div class="estimate-chip__body">
                <p class="estimate-chip__name">${displayName}${tag}</p>
                <p class="estimate-chip__meta">
                    ${formatIndianNumber(estimate.totals?.weight ?? 0, 1)} kg · ₹${formatIndianPrice(estimate.totals?.price ?? 0)}
                </p>
                ${estimate.productName ? `<p class="estimate-chip__product">${escapeHtml(estimate.productName)}</p>` : ''}
                <p class="estimate-chip__time">Saved ${formatEstimateTimestamp(estimate.timestamp)}</p>
            </div>
            <div class="estimate-chip__actions">
                <button type="button" class="chip-btn" data-estimate-action="load" data-estimate-id="${estimate.id}">${actionLabel}</button>
                <button type="button" class="chip-btn ghost" data-estimate-action="delete" data-estimate-id="${estimate.id}" aria-label="${estimate.isDraft ? 'Discard draft' : 'Delete estimate'}">&times;</button>
            </div>
        `;
        list.appendChild(card);
    });
}

function applySnapshot(snapshot) {
    if (!snapshot) return;
    draftUpdateSuspended = true;
    state.values = { ...snapshot.values };
    if (typeof snapshot.pricePerKg === 'number' && !Number.isNaN(snapshot.pricePerKg)) {
        state.pricePerKg = snapshot.pricePerKg;
    }
    state.productName = snapshot.productName || '';
    STEEL_DATA.forEach(({ size }) => ensureSizeState(size));

    renderFormFields();
    cacheInputElements();
    setupInputListeners();
    updateResults();
    persistState();
    draftUpdateSuspended = false;
}

function applySavedEstimate(id) {
    const estimates = Array.isArray(state.savedEstimates) ? state.savedEstimates : [];
    const selected = estimates.find(item => item.id === id);
    if (!selected) return;

    applySnapshot(selected);
    if (elements.estimateNameInput) {
        elements.estimateNameInput.value = selected.name || '';
    }

    // Reorder list so the recently used estimate bubbles up
    state.savedEstimates = [selected, ...estimates.filter(item => item.id !== id)];
    persistState();
    persistEstimatesCookie();
    renderSavedEstimates();
}

function deleteEstimate(id) {
    if (id === 'draft') {
        state.draftSnapshot = null;
        persistState();
        persistEstimatesCookie();
        renderSavedEstimates();
        return;
    }
    state.savedEstimates = (state.savedEstimates || []).filter(item => item.id !== id);
    persistState();
    persistEstimatesCookie();
    renderSavedEstimates();
}

function formatEstimateTimestamp(timestamp) {
    if (!timestamp) return 'just now';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) {
        return 'just now';
    }
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function attachHelpListeners() {
    const toggleModal = (modal, show) => {
        if (!modal) return;
        modal.classList.toggle('active', show);
    };
    const closeModal = (modal) => toggleModal(modal, false);

    if (elements.helpBtn) {
        elements.helpBtn.addEventListener('click', (e) => {
            e.preventDefault();
            toggleModal(elements.modal, true);
        });
    }

    if (elements.modalClose) {
        elements.modalClose.addEventListener('click', () => closeModal(elements.modal));
    }
    if (elements.modal) {
        elements.modal.addEventListener('click', (e) => {
            if (e.target === elements.modal) {
                closeModal(elements.modal);
            }
        });
    }

    if (elements.dataInfoBtn && elements.dataModal) {
        elements.dataInfoBtn.addEventListener('click', () => toggleModal(elements.dataModal, true));
    }
    if (elements.dataModalClose) {
        elements.dataModalClose.addEventListener('click', () => closeModal(elements.dataModal));
    }
    if (elements.dataModal) {
        elements.dataModal.addEventListener('click', (e) => {
            if (e.target === elements.dataModal) {
                closeModal(elements.dataModal);
            }
        });
    }

    document.addEventListener('keydown', (e) => {
        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && key === 's') {
            e.preventDefault();
            handleEstimateSave();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && key === 'r') {
            e.preventDefault();
            if (isTypingField(e.target)) {
                return;
            }
            elements.form.reset();
            updateResults();
            return;
        }

        if (isTypingField(e.target)) {
            return;
        }

        switch (key) {
            case '?':
                e.preventDefault();
                elements.modal.classList.toggle('active');
                break;
            case '1':
            case '2':
            case '3':
            case '4':
            case '5':
            case '6':
                e.preventDefault();
                const index = parseInt(e.key) - 1;
                if (inputRefs[index]) {
                    inputRefs[index].focus();
                    inputRefs[index].select();
                }
                break;
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeModal(elements.modal);
            closeModal(elements.dataModal);
        }
    });
}

// =============================
// Start App
// =============================
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
