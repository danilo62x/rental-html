/* ===== Pure query / filter / metric helpers — ports React src/data/query.ts =====
   Stateless functions over arrays. Exposes global.Query. */
(function (global) {
  // ---- Property search / filter ----
  const EMPTY_PROPERTY_FILTERS = { query: '', type: '', status: '', neighborhood: '', minRent: null, maxRent: null, bedrooms: null };
  const EMPTY_CONTRACT_FILTERS = { query: '', status: '' };
  const EMPTY_CHARGE_FILTERS = { query: '', competency: '', status: '' };

  function searchProperties(list, query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.neighborhood.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q)
    );
  }

  function filterProperties(list, f) {
    f = f || {};
    let out = list;
    if (f.query) out = searchProperties(out, f.query);
    if (f.type) out = out.filter((p) => p.type === f.type);
    if (f.status) out = out.filter((p) => p.status === f.status);
    if (f.neighborhood) out = out.filter((p) => p.neighborhood === f.neighborhood);
    if (f.minRent != null) out = out.filter((p) => p.rent >= f.minRent);
    if (f.maxRent != null) out = out.filter((p) => p.rent <= f.maxRent);
    if (f.bedrooms != null) out = out.filter((p) => p.bedrooms >= f.bedrooms);
    return out;
  }

  function sortProperties(list, key) {
    const out = list.slice();
    switch (key) {
      case 'rent-asc':
        return out.sort((a, b) => a.rent - b.rent);
      case 'rent-desc':
        return out.sort((a, b) => b.rent - a.rent);
      case 'area-desc':
        return out.sort((a, b) => b.area - a.area);
      case 'recent':
        return out.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
      case 'relevance':
      default:
        return out.sort((a, b) => Number(b.featured) - Number(a.featured));
    }
  }

  function paginate(list, page, pageSize) {
    const total = list.length;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const safe = Math.min(Math.max(1, page), pageCount);
    const start = (safe - 1) * pageSize;
    return { items: list.slice(start, start + pageSize), page: safe, pageCount, total };
  }

  function availableProperties(list) {
    return list.filter((p) => p.status === 'disponivel' || p.status === 'reservado');
  }

  function uniqueNeighborhoods(list) {
    return Array.from(new Set(list.map((p) => p.neighborhood))).sort();
  }

  // ---- Lookups ----
  function findBySlug(list, slug) {
    return list.find((p) => p.slug === slug);
  }
  function propertyById(list, id) {
    if (id == null) return undefined;
    return list.find((p) => p.id === id);
  }
  function similarProperties(list, p, limit) {
    limit = limit || 3;
    return availableProperties(list)
      .filter((x) => x.id !== p.id && (x.type === p.type || x.neighborhood === p.neighborhood))
      .slice(0, limit);
  }

  // ---- Contracts ----
  function filterContracts(list, f, tenantName, propertyTitle) {
    const q = (f.query || '').trim().toLowerCase();
    return list.filter((c) => {
      if (f.status && c.status !== f.status) return false;
      if (q) {
        const hay = `${c.code} ${tenantName(c.tenantId)} ${propertyTitle(c.propertyId)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function chargesForContract(charges, contractId) {
    return charges
      .filter((c) => c.contractId === contractId)
      .sort((a, b) => +new Date(b.dueDate) - +new Date(a.dueDate));
  }

  // ---- Charges (cobranças) ----
  /** Recompute status against today so persisted data ages correctly. */
  function liveChargeStatus(c) {
    if (c.status === 'paga' || c.paidDate) return 'paga';
    return new Date(c.dueDate).getTime() < Date.now() ? 'atrasada' : 'pendente';
  }

  function filterCharges(list, f, contractCode, tenantName) {
    const q = (f.query || '').trim().toLowerCase();
    return list
      .filter((c) => {
        if (f.competency && c.competency !== f.competency) return false;
        if (f.status && liveChargeStatus(c) !== f.status) return false;
        if (q) {
          const hay = `${contractCode(c.contractId)} ${tenantName(c.contractId)} ${c.competency}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => +new Date(b.dueDate) - +new Date(a.dueDate));
  }

  function uniqueCompetencies(list) {
    return Array.from(new Set(list.map((c) => c.competency))).sort().reverse();
  }

  function openTotal(list) {
    return list.filter((c) => liveChargeStatus(c) !== 'paga').reduce((s, c) => s + c.amount, 0);
  }
  function overdueTotal(list) {
    return list.filter((c) => liveChargeStatus(c) === 'atrasada').reduce((s, c) => s + c.amount, 0);
  }

  // ---- Dashboard metrics ----
  function isSameMonth(iso) {
    const d = new Date(iso);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }

  function computeMetrics(properties, contracts, charges, ownerFeePct) {
    const activeContracts = contracts.filter((c) => c.status === 'ativo' || c.status === 'atraso').length;
    const rentable = properties.length;
    const occupied = properties.filter((p) => p.status === 'alugado' || p.status === 'reservado').length;
    const occupancyRate = rentable === 0 ? 0 : (occupied / rentable) * 100;

    const receivableOpen = openTotal(charges);

    const billed = charges.reduce((s, c) => s + c.amount, 0);
    const overdue = overdueTotal(charges);
    const defaultRate = billed === 0 ? 0 : (overdue / billed) * 100;

    let monthPayout = 0;
    for (const c of charges) {
      if (liveChargeStatus(c) !== 'paga') continue;
      if (!isSameMonth(c.paidDate || c.dueDate)) continue;
      const contract = contracts.find((k) => k.id === c.contractId);
      if (!contract) continue;
      const fee = ownerFeePct(contract.ownerId) / 100;
      monthPayout += c.rent * (1 - fee);
    }

    const overdueCount = charges.filter((c) => liveChargeStatus(c) === 'atrasada').length;

    return { activeContracts, occupancyRate, receivableOpen, defaultRate, monthPayout, overdueCount };
  }

  /** Property counts grouped by type (dashboard donut). */
  function countByType(properties) {
    const out = { apartamento: 0, casa: 0, comercial: 0 };
    for (const p of properties) out[p.type]++;
    return Object.keys(out).map((type) => ({ type, count: out[type] }));
  }

  function countByStatus(properties) {
    const out = { disponivel: 0, alugado: 0, manutencao: 0, reservado: 0 };
    for (const p of properties) out[p.status]++;
    return out;
  }

  function monthKey(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
  }

  /** Received vs expected per month over a window (dashboard area chart). */
  function receivableSeries(charges, back) {
    back = back == null ? 5 : back;
    const now = new Date();
    const buckets = [];
    const index = new Map();
    for (let offset = -back; offset <= 0; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const key = monthKey(d);
      index.set(key, buckets.length);
      buckets.push({ key, received: 0, expected: 0 });
    }
    for (const c of charges) {
      const idx = index.get(monthKey(new Date(c.dueDate)));
      if (idx === undefined) continue;
      buckets[idx].expected += c.amount;
      if (liveChargeStatus(c) === 'paga') buckets[idx].received += c.amount;
    }
    return buckets.map((b) => ({ month: b.key, received: b.received, expected: b.expected }));
  }

  /** Charges due in the next `days` and still open, soonest first. */
  function upcomingDue(charges, days) {
    days = days == null ? 30 : days;
    const now = Date.now();
    const limit = now + days * 86400000;
    return charges
      .filter((c) => {
        if (liveChargeStatus(c) === 'paga') return false;
        return new Date(c.dueDate).getTime() <= limit;
      })
      .sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate));
  }

  function recentContracts(contracts, limit) {
    limit = limit == null ? 5 : limit;
    return contracts.slice().sort((a, b) => +new Date(b.startDate) - +new Date(a.startDate)).slice(0, limit);
  }

  // ---- Maintenance ----
  function openMaintenanceCount(list) {
    return list.filter((m) => m.status !== 'concluido').length;
  }

  global.Query = {
    EMPTY_PROPERTY_FILTERS,
    EMPTY_CONTRACT_FILTERS,
    EMPTY_CHARGE_FILTERS,
    searchProperties,
    filterProperties,
    sortProperties,
    paginate,
    availableProperties,
    uniqueNeighborhoods,
    findBySlug,
    propertyById,
    similarProperties,
    filterContracts,
    chargesForContract,
    liveChargeStatus,
    filterCharges,
    uniqueCompetencies,
    openTotal,
    overdueTotal,
    computeMetrics,
    countByType,
    countByStatus,
    receivableSeries,
    upcomingDue,
    recentContracts,
    openMaintenanceCount,
  };
})(window);
