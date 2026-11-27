/* ===== Rental store — mirrors React useRentalStore. Persist key "rn-rental" =====
   properties / owners / tenants / contracts / charges / maintenance + persisted
   filters, with CRUD actions. Exposes global.Rental. */
(function (global) {
  const STORAGE_KEY = 'rn-rental';

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }
  function slugify(title) {
    return title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function defaults() {
    return {
      properties: clone(Data.PROPERTIES),
      owners: clone(Data.OWNERS),
      tenants: clone(Data.TENANTS),
      contracts: clone(Data.CONTRACTS),
      charges: clone(Data.CHARGES),
      maintenance: clone(Data.MAINTENANCE),
      propertyFilters: { ...Query.EMPTY_PROPERTY_FILTERS },
      contractFilters: { ...Query.EMPTY_CONTRACT_FILTERS },
      chargeFilters: { ...Query.EMPTY_CHARGE_FILTERS },
    };
  }

  let state = defaults();
  const listeners = new Set();
  let seq = 1000;
  const nextId = () => ++seq;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        const d = defaults();
        state = {
          properties: p.properties || d.properties,
          owners: p.owners || d.owners,
          tenants: p.tenants || d.tenants,
          contracts: p.contracts || d.contracts,
          charges: p.charges || d.charges,
          maintenance: p.maintenance || d.maintenance,
          propertyFilters: p.propertyFilters || d.propertyFilters,
          contractFilters: p.contractFilters || d.contractFilters,
          chargeFilters: p.chargeFilters || d.chargeFilters,
        };
        const ids = []
          .concat(state.properties.map((x) => x.id))
          .concat(state.contracts.map((x) => x.id))
          .concat(state.maintenance.map((x) => x.id))
          .concat(state.charges.map((x) => x.id));
        const maxId = Math.max.apply(null, [0].concat(ids));
        if (maxId >= seq) seq = maxId + 1;
      }
    } catch (_) {}
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function emit() {
    persist();
    listeners.forEach((cb) => cb(state));
  }

  function get() {
    return state;
  }
  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  // ---- Properties ----
  function addProperty(draft) {
    const id = nextId();
    const property = {
      id,
      slug: `${slugify(draft.title)}-${id}`,
      title: draft.title,
      type: draft.type,
      status: draft.status,
      rent: draft.rent,
      condo: draft.condo,
      iptu: draft.iptu,
      bedrooms: draft.bedrooms,
      bathrooms: draft.bathrooms,
      parking: draft.parking,
      area: draft.area,
      address: draft.address,
      neighborhood: draft.neighborhood,
      city: draft.city,
      state: 'SP',
      description: '',
      amenities: [],
      photos: 4,
      ownerId: draft.ownerId,
      featured: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    state.properties = [property, ...state.properties];
    emit();
    return property;
  }
  function updateProperty(id, patch) {
    state.properties = state.properties.map((p) => (p.id === id ? { ...p, ...patch } : p));
    emit();
  }
  function setPropertyStatus(id, status) {
    updateProperty(id, { status });
  }
  function removeProperty(id) {
    state.properties = state.properties.filter((p) => p.id !== id);
    emit();
  }

  // ---- Contracts ----
  function createContract(draft) {
    const id = nextId();
    const prop = state.properties.find((p) => p.id === draft.propertyId);
    const contract = {
      id,
      code: `CT-${2025000 + id}`,
      propertyId: draft.propertyId,
      tenantId: draft.tenantId,
      ownerId: prop ? prop.ownerId : state.owners[0].id,
      startDate: draft.startDate,
      endDate: draft.endDate,
      rent: draft.rent,
      dueDay: draft.dueDay,
      index: draft.index,
      guarantee: draft.guarantee,
      status: 'ativo',
    };
    state.contracts = [contract, ...state.contracts];
    state.tenants = state.tenants.map((t) => (t.id === draft.tenantId ? { ...t, contractId: id } : t));
    // mark the property as rented
    state.properties = state.properties.map((p) => (p.id === draft.propertyId ? { ...p, status: 'alugado' } : p));
    emit();
    return contract;
  }

  // ---- Charges ----
  function markChargePaid(id) {
    state.charges = state.charges.map((c) =>
      c.id === id ? { ...c, status: 'paga', paidDate: new Date().toISOString().slice(0, 10) } : c
    );
    emit();
  }
  /** generate the current competência invoice for every active contract that lacks it */
  function generateCharges() {
    const now = new Date();
    const competency = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    const active = state.contracts.filter((c) => c.status === 'ativo' || c.status === 'atraso');
    const existing = new Set(state.charges.filter((c) => c.competency === competency).map((c) => c.contractId));
    const fresh = [];
    for (const c of active) {
      if (existing.has(c.id)) continue;
      const prop = state.properties.find((p) => p.id === c.propertyId);
      if (!prop) continue;
      const id = nextId();
      const amount = c.rent + prop.condo + prop.iptu;
      const dueDate = `${competency}-${pad2(Math.min(c.dueDay, 28))}`;
      fresh.push({
        id,
        contractId: c.id,
        competency,
        amount,
        rent: c.rent,
        condo: prop.condo,
        iptu: prop.iptu,
        dueDate,
        paidDate: null,
        status: 'pendente',
        barcode: `34191.${pad2(c.id)}${pad2(now.getMonth() + 1)} ${String(amount).padStart(5, '0')}.000000 ${now.getFullYear()}`,
      });
    }
    if (fresh.length) {
      state.charges = [...fresh, ...state.charges];
      emit();
    }
    return fresh.length;
  }

  // ---- Maintenance ----
  function openMaintenance(draft) {
    const id = nextId();
    const ticket = {
      id,
      code: `OS-${4000 + id}`,
      propertyId: draft.propertyId,
      contractId: draft.contractId,
      type: draft.type,
      title: draft.title,
      description: draft.description,
      status: 'aberto',
      priority: draft.priority,
      openedAt: new Date().toISOString().slice(0, 10),
      scheduledAt: null,
      cost: draft.cost,
    };
    state.maintenance = [ticket, ...state.maintenance];
    emit();
    return ticket;
  }
  function setMaintenanceStatus(id, status, scheduledAt) {
    state.maintenance = state.maintenance.map((m) =>
      m.id === id ? { ...m, status, scheduledAt: scheduledAt != null ? scheduledAt : m.scheduledAt } : m
    );
    emit();
  }

  // ---- Filters (persisted) ----
  function setPropertyFilters(patch) {
    state.propertyFilters = { ...state.propertyFilters, ...patch };
    emit();
  }
  function resetPropertyFilters() {
    state.propertyFilters = { ...Query.EMPTY_PROPERTY_FILTERS };
    emit();
  }
  function setContractFilters(patch) {
    state.contractFilters = { ...state.contractFilters, ...patch };
    emit();
  }
  function resetContractFilters() {
    state.contractFilters = { ...Query.EMPTY_CONTRACT_FILTERS };
    emit();
  }
  function setChargeFilters(patch) {
    state.chargeFilters = { ...state.chargeFilters, ...patch };
    emit();
  }
  function resetChargeFilters() {
    state.chargeFilters = { ...Query.EMPTY_CHARGE_FILTERS };
    emit();
  }

  function reset() {
    state = defaults();
    emit();
  }

  // ---- Lookups bound to current store ----
  function lookups() {
    return {
      propertyById: (id) => state.properties.find((p) => p.id === id),
      propertyTitle: (id) => {
        const p = state.properties.find((x) => x.id === id);
        return p ? p.title : '—';
      },
      tenantById: (id) => state.tenants.find((t) => t.id === id),
      tenantName: (id) => {
        const t = state.tenants.find((x) => x.id === id);
        return t ? t.name : '—';
      },
      ownerById: (id) => state.owners.find((o) => o.id === id),
      ownerName: (id) => {
        const o = state.owners.find((x) => x.id === id);
        return o ? o.name : '—';
      },
      ownerFeePct: (id) => {
        const o = state.owners.find((x) => x.id === id);
        return o ? o.feePct : 10;
      },
      contractById: (id) => state.contracts.find((c) => c.id === id),
      contractCode: (id) => {
        const c = state.contracts.find((x) => x.id === id);
        return c ? c.code : '—';
      },
      contractTenantName: (contractId) => {
        const c = state.contracts.find((k) => k.id === contractId);
        if (!c) return '—';
        const t = state.tenants.find((x) => x.id === c.tenantId);
        return t ? t.name : '—';
      },
    };
  }

  load();

  global.Rental = {
    get,
    subscribe,
    lookups,
    addProperty,
    updateProperty,
    setPropertyStatus,
    removeProperty,
    createContract,
    markChargePaid,
    generateCharges,
    openMaintenance,
    setMaintenanceStatus,
    setPropertyFilters,
    resetPropertyFilters,
    setContractFilters,
    resetContractFilters,
    setChargeFilters,
    resetChargeFilters,
    reset,
  };
})(window);
