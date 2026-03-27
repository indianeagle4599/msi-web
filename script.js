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
    { size: '25mm', weightPerRod: 45.50, weightPerBundle: 45.50 }
];

// =============================
// State Manager
// =============================
class StateManager {
    constructor() {
        this.state = {
            modes: {},
            values: {},
            helpPersisted: false,
            inputs: {},
            pricePerKg: 71.62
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

// =============================
// DOM Elements
// =============================
const elements = {
    formGrid: document.getElementById('formGrid'),
    form: document.getElementById('calculatorForm'),
    totalWeight: document.getElementById('totalWeight'),
    totalPrice: document.getElementById('totalPrice'),
    helpBtn: document.getElementById('helpBtn'),
    modeDescription: document.getElementById('modeDescription'),
    modal: document.getElementById('shortcutsModal'),
    modalClose: document.getElementById('modalClose'),
    tooltip: document.getElementById('shortcutsTooltip')
};

// =============================
// Initialization
// =============================
function init() {
    // Initialize modes and values for each thickness if not already set
    STEEL_DATA.forEach(data => {
        if (!state.modes[data.size]) {
            state.modes[data.size] = 'rods';
        }
        if (!state.values[data.size]) {
            state.values[data.size] = 0;
        }
    });
    updateModeDescription();
    renderFormFields();
    setupEventListeners();
    attachHelpListeners();
    cacheInputElements();

    // Set initial price value
    setTimeout(() => {
        const priceInput = document.getElementById('pricePerKg');
        if (priceInput) {
            priceInput.value = state.pricePerKg;
            updateResults();
        }
    }, 0);
}

// =============================
// UI Rendering
// =============================
function renderFormFields() {
    elements.formGrid.innerHTML = '';

    STEEL_DATA.forEach((data, index) => {
        const mode = state.modes[data.size];
        const group = document.createElement('div');
        group.className = 'form-group';
        group.innerHTML = `
            <div class="input-header">
                <label for="input-${index}">${data.size}:</label>
            </div>
            <input
                type="text"
                id="input-${index}"
                class="calculator-input"
                placeholder="0"
                data-size="${data.size}"
                data-index="${index}"
                value="${state.values[data.size] === 0 ? '' : formatIndianNumber(state.values[data.size], 1)}"
            >
            <div class="result">
                <div>
                    <span class="result-label">Weight (${mode === 'rods' ? 'Rods' : 'Bundles'}):</span>
                    <span class="result-value" data-size="${data.size}">0</span>
                    <span class="unit">kg</span>
                </div>
                <button type="button" class="btn-toggle-small" data-size="${data.size}" title="Toggle ${data.size} mode">
                    <span class="mode-label">${mode === 'rods' ? 'Bundles' : 'Rods'}</span>
                </button>
            </div>
        `;
        elements.formGrid.appendChild(group);
    });

    const priceGroup = document.createElement('div');
    priceGroup.className = 'form-group';
    priceGroup.innerHTML = `
        <label for="pricePerKg">Price per kg:</label>
        <input
            type="text"
            id="pricePerKg"
            class="calculator-input"
            placeholder="0"
            value="${formatIndianPrice(state.pricePerKg)}"
        >
    `;
    elements.formGrid.appendChild(priceGroup);
}

function updateModeDescription() {
    // Remove global mode description since each thickness has its own mode
    if (!elements.modeDescription) return;
    elements.modeDescription.textContent = 'Enter quantities for each thickness';
}

function updateToggleButton() {
    // Remove global toggle button functionality
}

// =============================
// Calculator
// =============================
function getWeightPerUnit(size) {
    const data = STEEL_DATA.find(d => d.size === size);
    const mode = state.modes[size];
    return mode === 'rods' ? data.weightPerRod : data.weightPerBundle;
}

function getInputValue(size) {
    return state.values[size] || 0;
}

function calculateWeight(size) {
    const quantity = getInputValue(size);
    const weight = quantity * getWeightPerUnit(size);
    return Math.round(weight * 10) / 10;
}

function calculateTotal() {
    const total = STEEL_DATA.reduce((sum, data) => sum + calculateWeight(data.size), 0);
    return Math.round(total * 10) / 10;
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

    const totalPrice = Math.round(total * state.pricePerKg * 100) / 100;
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
// Mode Toggle
// =============================
function toggleMode(size) {
    const focusedElement = document.activeElement;
    const focusedSize = focusedElement?.dataset?.size;

    state.modes[size] = state.modes[size] === 'rods' ? 'bundles' : 'rods';
    renderFormFields();
    cacheInputElements();
    setupInputListeners();
    updateResults();

    if (focusedSize === size) {
        const input = document.querySelector(`input[data-size="${size}"]`);
        if (input) {
            input.focus();
            input.select();
        }
    }
}

// =============================
// Event Listeners
// =============================
function setupEventListeners() {
    // Handle per-thickness toggle buttons
    document.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-toggle-small') || e.target.closest('.btn-toggle-small')) {
            const button = e.target.classList.contains('btn-toggle-small') ? e.target : e.target.closest('.btn-toggle-small');
            const size = button.dataset.size;
            if (size) {
                toggleMode(size);
            }
        }
    });

    elements.form.addEventListener('reset', () => {
        // Reset to initial state
        STEEL_DATA.forEach(data => {
            state.modes[data.size] = 'rods';
            state.values[data.size] = 0;
        });
        state.pricePerKg = 71.62;
        renderFormFields();
        cacheInputElements();
        setupInputListeners();
        updateResults();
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
                const num = parseFloat(raw) || 0;
                state.values[size] = num;
            } else if (e.target.id === 'pricePerKg') {
                const num = parseFloat(raw) || 0;
                state.pricePerKg = num;
            }
            updateResults();
        });

        input.addEventListener('focus', (e) => {
            const size = e.target.dataset.size;
            if (size) {
                e.target.value = state.values[size] === 0 ? '' : state.values[size].toString();
            } else if (e.target.id === 'pricePerKg') {
                e.target.value = state.pricePerKg.toString();
            }
        });

        input.addEventListener('blur', (e) => {
            const size = e.target.dataset.size;
            if (size) {
                e.target.value = state.values[size] === 0 ? '' : formatIndianNumber(state.values[size], 1);
            } else if (e.target.id === 'pricePerKg') {
                e.target.value = formatIndianPrice(state.pricePerKg);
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
    state.inputs = {};
    STEEL_DATA.forEach((data, index) => {
        state.inputs[index] = document.getElementById(`input-${index}`);
    });
}

function attachHelpListeners() {
    elements.helpBtn.addEventListener('mouseenter', () => {
        if (!state.helpPersisted) {
            elements.tooltip.classList.add('visible');
        }
    });

    elements.helpBtn.addEventListener('mouseleave', () => {
        if (!state.helpPersisted) {
            elements.tooltip.classList.remove('visible');
        }
    });

    elements.helpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.helpPersisted = !state.helpPersisted;
        if (state.helpPersisted) {
            elements.tooltip.classList.add('visible');
        } else {
            elements.tooltip.classList.remove('visible');
        }
    });

    elements.modalClose.addEventListener('click', () => {
        elements.modal.classList.remove('active');
    });

    elements.modal.addEventListener('click', (e) => {
        if (e.target === elements.modal) {
            elements.modal.classList.remove('active');
        }
    });

    document.addEventListener('keydown', (e) => {
        // Toggle focused input's mode with T (does not modify quantity)
        if (e.key.toLowerCase() === 't') {
            const active = document.activeElement;
            if (active && active.classList.contains('calculator-input') && active.dataset.size) {
                e.preventDefault();
                toggleMode(active.dataset.size);
                return;
            }
        }

        if (e.target.classList.contains('calculator-input')) {
            return;
        }

        switch (e.key.toLowerCase()) {
            case 'r':
                e.preventDefault();
                elements.form.reset();
                updateResults();
                break;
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
                if (state.inputs[index]) {
                    state.inputs[index].focus();
                    state.inputs[index].select();
                }
                break;
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            elements.modal.classList.remove('active');
            elements.tooltip.classList.remove('visible');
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
