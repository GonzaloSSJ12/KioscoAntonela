/* app.js - completo: pedidos, estados con timestamps, notificaciones, ABM productos, sincronización */
(function(){
  // LocalStorage keys
  const K_PRODUCTS = 'kiosco_products_v6';
  const K_ORDERS   = 'kiosco_orders_v6';
  const K_COUNTER  = 'kiosco_counter_v6';
  const K_STUDENTS = 'kiosco_students_v6';
  const K_CFG      = 'kiosco_cfg_v6';

  // Seed products
  const SEED = [
    {id:1,name:'Sándwich caliente',cat:'comida',price:480,image:'https://images.unsplash.com/photo-1550547660-d9450f859349?q=80&w=800&auto=format&fit=crop'},
    {id:2,name:'Papas fritas',cat:'comida',price:250,image:'https://images.unsplash.com/photo-1586190848861-99aa4a171e90?q=80&w=800&auto=format&fit=crop'},
    {id:3,name:'Chupetín',cat:'golosinas',price:80,image:'https://images.unsplash.com/photo-1612457541299-5f6130f0c4a6?q=80&w=800&auto=format&fit=crop'},
    {id:4,name:'Barrita de cereal',cat:'golosinas',price:140,image:'https://images.unsplash.com/photo-1606756799271-0b1f6b2d8c2f?q=80&w=800&auto=format&fit=crop'},
    {id:5,name:'Gaseosa 500ml',cat:'bebidas',price:220,image:'https://images.unsplash.com/photo-1575936123452-b67c3203c357?q=80&w=800&auto=format&fit=crop'},
    {id:6,name:'Agua 600ml',cat:'bebidas',price:110,image:'https://images.unsplash.com/photo-1504754524776-8f4f37790ca0?q=80&w=800&auto=format&fit=crop'}
  ];

  function load(key, fallback){ try{ const raw = localStorage.getItem(key); if(!raw) return fallback; return JSON.parse(raw);}catch(e){ return fallback; } }
  function save(key, val){ localStorage.setItem(key, JSON.stringify(val)); }

  function initSeed(){
    if(!localStorage.getItem(K_PRODUCTS)) save(K_PRODUCTS, SEED);
    if(!localStorage.getItem(K_ORDERS)) save(K_ORDERS, []);
    if(!localStorage.getItem(K_COUNTER)) localStorage.setItem(K_COUNTER, '0');
    if(!localStorage.getItem(K_STUDENTS)) save(K_STUDENTS, {});
    if(!localStorage.getItem(K_CFG)) save(K_CFG, {cooldownHours:2, avgServiceSec:45});
  }
  initSeed();

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const money = v => '$' + Number(v).toLocaleString('es-AR');
  const fmtDate = t => new Date(t).toLocaleString('es-AR');

  // Messaging with BroadcastChannel & fallback via localStorage messages
  const CHANNEL_NAME = 'kiosco_channel_v1';
  let bc = null;
  try { if('BroadcastChannel' in window) bc = new BroadcastChannel(CHANNEL_NAME); } catch(e){ bc = null; }
  function sendMessage(msg){
    try{
      if(bc) bc.postMessage(msg);
      else localStorage.setItem('kiosco_msg_'+Date.now(), JSON.stringify(msg));
    }catch(e){
      localStorage.setItem('kiosco_msg_'+Date.now(), JSON.stringify(msg));
    }
  }
  function handleIncomingMessage(msg){
    if(!msg || !msg.type) return;
    window.dispatchEvent(new CustomEvent('kiosco:msg', {detail: msg}));
  }
  if(bc) bc.onmessage = (ev) => handleIncomingMessage(ev.data);
  window.addEventListener('storage', (e) => {
    if(e.key && e.key.startsWith('kiosco_msg_')){
      try{ const msg = JSON.parse(e.newValue); handleIncomingMessage(msg); }catch(err){}
    }
  });

  // Notifications + beep
  async function requestNotificationPermission(){ if(!('Notification' in window)) return false; if(Notification.permission === 'granted') return true; try{ const p = await Notification.requestPermission(); return p === 'granted'; }catch(e){ return false; } }
  function showSystemNotification(title, body){ if('Notification' in window && Notification.permission === 'granted'){ try{ const n = new Notification(title, { body }); setTimeout(()=> n.close(), 5000); }catch(e){} } }
  function beep(){ try{ const ctx = new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.type='sine'; o.frequency.value=880; g.gain.value=0.04; o.connect(g); g.connect(ctx.destination); o.start(); setTimeout(()=>{ o.stop(); ctx.close(); }, 160); }catch(e){} }
  function toast(txt){ const t = document.createElement('div'); t.className = 'toast'; t.textContent = txt; document.body.appendChild(t); setTimeout(()=> t.remove(), 1800); }

  // Generic: show tab panel
  function showHashPanel(prefix){
    const hash = (location.hash || '#pedidos').replace('#','');
    if(prefix === 'student'){
      ['panel-pedidos','panel-miturno','panel-config'].forEach(id => { const el = document.getElementById(id); if(el) el.style.display='none'; });
      if(hash === 'miturno') document.getElementById('panel-miturno').style.display='block';
      else if(hash === 'config') document.getElementById('panel-config').style.display='block';
      else document.getElementById('panel-pedidos').style.display='block';
      $$('.tabs .tab').forEach(a => a.classList.toggle('active', a.getAttribute('href').endsWith('#'+hash)));
    }
    if(prefix === 'seller'){
      ['seller-orders','seller-products','seller-config'].forEach(id => { const el = document.getElementById(id); if(el) el.style.display='none'; });
      if(hash === 'products') document.getElementById('seller-products').style.display='block';
      else if(hash === 'config') document.getElementById('seller-config').style.display='block';
      else document.getElementById('seller-orders').style.display='block';
      $$('.tabs .tab').forEach(a => a.classList.toggle('active', a.getAttribute('href').endsWith('#'+hash)));
    }
  }

  // Init
  document.addEventListener('DOMContentLoaded', ()=>{
    const page = location.pathname.split('/').pop();
    if(page === 'student.html') initStudent();
    if(page === 'seller.html') initSeller();

    // global message reaction: show some UI hints
    window.addEventListener('kiosco:msg', (ev)=>{
      const m = ev.detail;
      const page = location.pathname.split('/').pop();
      if(page === 'seller.html' && m.type === 'order_placed'){
        toast('Nuevo pedido: ' + (m.payload && m.payload.token ? m.payload.token : ''));
        showSystemNotification('Nuevo pedido', (m.payload && m.payload.token ? m.payload.token + ' — ' + (m.payload.studentName||'') : ''));
      }
      if(page === 'student.html' && m.type === 'order_called'){
        const active = localStorage.getItem('kiosco_student_active') || '';
        if(active && m.payload && m.payload.studentId === active){
          showSystemNotification('Tu pedido fue llamado', (m.payload.token || ''));
          beep();
          toast('¡Tu pedido fue llamado! ' + (m.payload.token||''));
          document.getElementById('myTicket')?.classList.add('called-highlight');
          setTimeout(()=> document.getElementById('myTicket')?.classList.remove('called-highlight'), 4000);
        }
      }
    });
  });

  // ---------------- STUDENT ----------------
  function initStudent(){
    initSeed();
    let cart = [];
    const prodGrid = $('#prodGrid'); const search = $('#searchProd'); const filter = $('#filterCat');
    const stuId = $('#stuId'); const stuName = $('#stuName'); const stuLastname = $('#stuLastname');
    const stuCourse = $('#stuCourse'); const stuDivision = $('#stuDivision'); const stuTurn = $('#stuTurn');
    const saveBtn = $('#saveStudent'); const clearBtn = $('#clearStudent'); const stuStatus = $('#stuStatus');
    const cartPreview = $('#cartPreview'); const placeBtn = $('#placeOrder'); const emptyBtn = $('#emptyCart');
    const myTicket = $('#myTicket'); const queueList = $('#queueList'); const cfgCooldown = $('#cfgCooldown'); const enableNotifs = $('#enableNotifs');

    const cfg = load(K_CFG, {cooldownHours:2, avgServiceSec:45}); cfgCooldown.value = cfg.cooldownHours;

    // restore student
    const students = load(K_STUDENTS, {});
    const active = localStorage.getItem('kiosco_student_active') || '';
    if(active){
      const s = students[active] || {};
      stuId.value = active; stuName.value = s.name || ''; stuLastname.value = s.lastname || '';
      stuCourse.value = s.course || ''; stuDivision.value = s.division || ''; stuTurn.value = s.turno || 'mañana';
      stuStatus.textContent = `Identificado: ${stuName.value} ${stuLastname.value} (${active})`;
    } else stuStatus.textContent = 'No identificado';

    if(enableNotifs) enableNotifs.addEventListener('click', async ()=> {
      const ok = await requestNotificationPermission();
      toast(ok ? 'Notificaciones activadas' : 'Notificaciones no autorizadas');
    });

    function renderProducts(list){
      const products = load(K_PRODUCTS, []);
      const items = list || products;
      prodGrid.innerHTML = '';
      if(!items.length){ prodGrid.innerHTML = '<div class="small-muted">Sin productos</div>'; return; }
      items.forEach(p=>{
        const div = document.createElement('div'); div.className = 'product-card fade-in';
        div.innerHTML = `
          <img class="product-media" src="${p.image||''}" alt="${p.name}" />
          <div style="padding:8px">
            <div class="product-title">${p.name}</div>
            <div class="product-meta"><div class="small-muted">${p.cat}</div><div class="price">${money(p.price)}</div></div>
            <div class="product-controls">
              <input class="qty" type="number" min="1" value="1" />
              <button class="btn addBtn" data-id="${p.id}">Agregar</button>
              <button class="btn ghost infoBtn" data-id="${p.id}">Detalles</button>
            </div>
          </div>`;
        prodGrid.appendChild(div);
      });
      $$('.addBtn').forEach(b=> b.addEventListener('click', ()=>{
        const id = Number(b.dataset.id); 
        // the qty input is sibling of the button inside product-controls
        const parent = b.closest('.product-controls');
        const qtyInput = parent ? parent.querySelector('.qty') : null;
        const qty = Number(qtyInput ? qtyInput.value : 1) || 1;
        addToCart(id, qty);
      }));
      $$('.infoBtn').forEach(b=> b.addEventListener('click', ()=> {
        const p = load(K_PRODUCTS, []).find(x => x.id == b.dataset.id);
        alert(p.name + '\n' + money(p.price) + '\nCategoría: ' + p.cat);
      }));
    }

    function applyFilter(){
      const q = (search.value||'').trim().toLowerCase(); const cat = filter.value;
      let list = load(K_PRODUCTS, []);
      if(cat !== 'all') list = list.filter(x => x.cat === cat);
      if(q) list = list.filter(x => x.name.toLowerCase().includes(q));
      renderProducts(list);
    }
    search.addEventListener('input', applyFilter); filter.addEventListener('change', applyFilter);

    function addToCart(id, qty){
      const p = load(K_PRODUCTS, []).find(x => x.id === id); if(!p) return;
      const e = cart.find(c => c.id === id); if(e) e.qty += qty; else cart.push({id, qty}); renderCart(); toast(`${qty} × ${p.name} agregado`);
    }
    function renderCart(){
      cartPreview.innerHTML = '';
      if(!cart.length){ cartPreview.innerHTML = 'Carrito vacío'; return; }
      let total = 0;
      cart.forEach(i=>{
        const p = load(K_PRODUCTS, []).find(x => x.id === i.id) || {name:'?', price:0};
        const sub = p.price * i.qty; total += sub;
        const row = document.createElement('div'); row.style.display='flex'; row.style.justifyContent='space-between'; row.style.padding='6px 0';
        row.innerHTML = `<div>${p.name} × ${i.qty}</div><div>${money(sub)}</div>`; cartPreview.appendChild(row);
      });
      const tot = document.createElement('div'); tot.style.marginTop='8px'; tot.innerHTML = `<strong>Total: ${money(total)}</strong>`; cartPreview.appendChild(tot);
    }
    emptyBtn.addEventListener('click', ()=> { if(confirm('Vaciar carrito?')){ cart = []; renderCart(); } });

    saveBtn.addEventListener('click', ()=>{
      const id = (stuId.value||'').trim(); if(!id){ alert('Ingresá identificación'); return; }
      const sname = (stuName.value||'').trim(); const slast = (stuLastname.value||'').trim();
      const course = (stuCourse.value||'').trim(); const division = (stuDivision.value||'').trim(); const turno = (stuTurn.value||'mañana');
      const students = load(K_STUDENTS, {});
      students[id] = students[id] || { name:'', lastname:'', lastOrder:0, course:'', division:'', turno:'' };
      students[id].name = sname; students[id].lastname = slast; students[id].course = course; students[id].division = division; students[id].turno = turno;
      save(K_STUDENTS, students);
      localStorage.setItem('kiosco_student_active', id);
      stuStatus.textContent = `Identificado: ${sname} ${slast} (${id})`;
      toast('Identificación guardada (podés modificarla luego)');
      sendMessage({type:'students_updated', payload:{studentId:id}});
    });

    clearBtn.addEventListener('click', ()=>{
      if(!confirm('Desvincular tu sesión local? Tus datos seguirán guardados y podrán ser modificados desde Admin.')) return;
      localStorage.removeItem('kiosco_student_active'); stuStatus.textContent = 'No identificado'; toast('Desvinculado localmente. Tus datos siguen guardados.');
    });

    placeBtn.addEventListener('click', ()=>{
      const active = localStorage.getItem('kiosco_student_active');
      if(!active){ alert('Guardá tu identificación antes de pedir'); return; }
      if(!cart.length){ alert('Carrito vacío'); return; }
      const students = load(K_STUDENTS, {}); const st = students[active] || {name:'', lastname:'', course:'', division:'', turno:'mañana'};
      const cfg = load(K_CFG, {cooldownHours:2, avgServiceSec:45});
      if((st.lastOrder || 0) && Date.now() - st.lastOrder < cfg.cooldownHours * 3600 * 1000){
        // warning only; not blocking
        toast('Aviso: registramos pedidos frecuentes, pero la restricción está desactivada en demo.');
      }
      let counter = Number(localStorage.getItem(K_COUNTER) || '0') + 1; localStorage.setItem(K_COUNTER, String(counter));
      const token = 'T-' + String(counter).padStart(3,'0');
      const order = {
        id: 'ORD-' + Date.now(),
        token,
        studentId: active,
        studentName: st.name || '',
        studentLastname: st.lastname || '',
        studentCourse: st.course || '',
        studentDivision: st.division || '',
        studentTurno: st.turno || '',
        items: JSON.parse(JSON.stringify(cart)),
        status: 'pending',
        createdAt: Date.now(),
        preparedAt: null,
        calledAt: null,
        deliveredAt: null
      };
      const orders = load(K_ORDERS, []); orders.push(order); save(K_ORDERS, orders);
      st.lastOrder = Date.now(); students[active] = st; save(K_STUDENTS, students);
      cart = []; renderCart(); renderMyTicket(); renderQueue();
      sendMessage({type:'order_placed', payload: order});
      toast('Pedido registrado: ' + token);
    });

    function renderMyTicket(){
      const active = localStorage.getItem('kiosco_student_active'); const area = $('#myTicket');
      if(!active){ area.innerHTML = '<div class="small-muted">No identificado</div>'; return; }
      const O = load(K_ORDERS, []); const my = O.find(o => o.studentId === active && (o.status === 'pending' || o.status === 'realizado' || o.status === 'called'));
      if(!my){ area.innerHTML = '<div class="small-muted">No tenés pedidos activos</div>'; return; }
      const pos = getPosition(my.id);
      const cfg = load(K_CFG, {cooldownHours:2, avgServiceSec:45});
      const est = Math.ceil((pos - 1) * (cfg.avgServiceSec) / 60);
      area.innerHTML = `<div class="big-token" style="font-size:30px;font-weight:900">${my.token}</div>
                        <div class="small-muted">${my.studentName} ${my.studentLastname} • ${my.studentCourse}${my.studentDivision} • ${my.studentTurno}</div>
                        <div class="small-muted">Pedido: ${fmtDate(my.createdAt)}</div>
                        <div class="small-muted">Estado: ${my.status}${my.preparedAt ? ' • Preparado: '+fmtDate(my.preparedAt) : ''}${my.calledAt ? ' • Llamado: '+fmtDate(my.calledAt):''}</div>
                        <div class="small-muted">Posición: ${pos} • Espera aprox: ${est} min</div>`;
      if(my.status === 'called'){
        area.innerHTML += `<div style="margin-top:8px"><button id="confirmPick" class="btn">Confirmar retiro</button></div>`;
        $('#confirmPick').addEventListener('click', ()=>{
          if(confirm('Confirmás que retiraste tu pedido?')){ markServed(my.id); renderMyTicket(); }
        });
      }
    }

    function renderQueue(){
      const q = load(K_ORDERS, []).filter(o => o.status === 'pending' || o.status === 'realizado' || o.status === 'called').sort((a,b) => a.createdAt - b.createdAt);
      queueList.innerHTML = '';
      if(!q.length){ queueList.innerHTML = '<div class="small-muted">Sin pedidos</div>'; return; }
      q.forEach((o,i)=>{
        const d = document.createElement('div'); d.className = 'order-row';
        let badge = '';
        if(o.status === 'called') badge = '<span class="called-badge">Llamado</span>';
        d.innerHTML = `<div style="flex:1"><strong style="font-size:16px">${o.token}</strong> <span class="highlight-student" style="margin-left:10px">${o.studentName} ${o.studentLastname}</span><div class="order-meta">${o.studentCourse || '-'}${o.studentDivision ? ' ' + o.studentDivision : ''} • ${o.studentTurno || '-'}</div>${badge}</div><div class="small-muted">Pos ${i+1}</div>`;
        queueList.appendChild(d);
      });
    }

    function markServed(orderId){
      const O = load(K_ORDERS, []); const o = O.find(x => x.id === orderId); if(!o) return;
      o.status = 'served'; o.deliveredAt = Date.now(); save(K_ORDERS, O);
      renderQueue(); renderMyTicket();
      sendMessage({type:'order_update', payload:{id: orderId, status: 'served', deliveredAt: o.deliveredAt}});
    }

    function getPosition(orderId){
      const pending = load(K_ORDERS, []).filter(o => o.status === 'pending' || o.status === 'realizado' || o.status === 'called').sort((a,b) => a.createdAt - b.createdAt);
      const idx = pending.findIndex(x => x.id === orderId); return idx >=0 ? idx+1 : '-';
    }

    // storage & channel reactions
    window.addEventListener('storage', (e) => { if(e.key === K_ORDERS){ renderQueue(); renderMyTicket(); } });
    window.addEventListener('kiosco:msg', (ev) => { const m = ev.detail; if(m.type === 'order_called'){ const active = localStorage.getItem('kiosco_student_active'); if(active && m.payload && m.payload.studentId === active){ showSystemNotification('Tu pedido fue llamado', m.payload.token || ''); beep(); toast('Te llamaron: ' + (m.payload.token||'')); } } });

    showHashPanel('student'); window.addEventListener('hashchange', ()=> showHashPanel('student'));

    // initial render
    renderProducts(); renderCart(); renderMyTicket(); renderQueue();
  }

  // ---------------- SELLER ----------------
  function initSeller(){
    initSeed();
    const ordersList = $('#ordersList'); const callNext = $('#callNext'); const clearServed = $('#clearServed');
    const adminProducts = $('#adminProducts'); const prodForm = $('#prodForm'); const pName = $('#pName'); const pPrice = $('#pPrice'); const pCat = $('#pCat'); const pImg = $('#pImg'); const pId = $('#pId'); const resetProd = $('#resetProd'); const cfgAvg = $('#cfgAvg'); const filterCourse = $('#filterCourse'); const enableNotifsSeller = $('#enableNotifsSeller');

    const cfg = load(K_CFG, {cooldownHours:2, avgServiceSec:45}); cfgAvg.value = cfg.avgServiceSec;

    if(enableNotifsSeller) enableNotifsSeller.addEventListener('click', async ()=> {
      const ok = await requestNotificationPermission(); toast(ok ? 'Notificaciones activadas' : 'Notificaciones no autorizadas');
    });

    // handle broadcast messages
    window.addEventListener('kiosco:msg', (ev)=> {
      const m = ev.detail;
      if(m.type === 'order_placed'){ showSystemNotification('Nuevo pedido', `${m.payload.token} — ${m.payload.studentName}`); renderOrders(); }
      if(m.type === 'students_updated'){ renderOrders(); }
      if(m.type === 'products_updated'){ renderAdminProducts(); }
    });

    function renderOrders(){
      const orders = load(K_ORDERS, []).slice().sort((a,b) => a.createdAt - b.createdAt);
      // courses
      const courses = {};
      orders.forEach(o => { const c = o.studentCourse || 'Sin curso'; courses[c] = (courses[c]||0)+1; });
      filterCourse.innerHTML = '<option value="all">Todos</option>';
      Object.keys(courses).forEach(c => { const opt = document.createElement('option'); opt.value = c; opt.textContent = c + ' (' + courses[c] + ')'; filterCourse.appendChild(opt); });

      const sel = filterCourse.value || 'all';
      ordersList.innerHTML = '';
      const filtered = sel === 'all' ? orders : orders.filter(o => (o.studentCourse || 'Sin curso') === sel);
      if(!filtered.length){ ordersList.innerHTML = '<div class="small-muted">Sin pedidos</div>'; return; }

      filtered.forEach(o=>{
        const row = document.createElement('div'); row.className = 'order-row';
        // status class
        let statusClass = 'status-pending';
        if(o.status === 'realizado') statusClass = 'status-realizado';
        if(o.status === 'called') statusClass = 'status-called';
        if(o.status === 'served') statusClass = 'status-served';

        const statusHtml = `<span class="status-badge ${statusClass}">${o.status.toUpperCase()}</span>`;
        const studentNameHtml = `<span class="highlight-student">${o.studentName} ${o.studentLastname}</span>`;
        const metaHtml = `<div class="order-meta">Curso: ${o.studentCourse || '-'}${o.studentDivision ? ' ' + o.studentDivision : ''} • Turno: ${o.studentTurno || '-'} • Pedido: ${fmtDate(o.createdAt)}</div>`;
        const itemsSummary = o.items.map(it => { const prod = (load(K_PRODUCTS, []).find(p => p.id === it.id) || {name:'?'}); return `${prod.name}×${it.qty}`; }).join(', ');
        const times = [];
        if(o.preparedAt) times.push(`Preparado: ${fmtDate(o.preparedAt)}`);
        if(o.calledAt) times.push(`Llamado: ${fmtDate(o.calledAt)}`);
        if(o.deliveredAt) times.push(`Entregado: ${fmtDate(o.deliveredAt)}`);
        const timesHtml = times.length ? `<div class="order-meta">${times.join(' • ')}</div>` : '';

        row.innerHTML = `
          <div class="left">
            <div style="display:flex;align-items:center;gap:12px">
              <div><strong style="font-size:16px">${o.token}</strong> ${studentNameHtml}</div>
              <div style="margin-left:auto">${statusHtml}</div>
            </div>
            ${metaHtml}
            <div class="small-muted">Artículos: ${itemsSummary}</div>
            ${timesHtml}
          </div>
          <div class="right">
            ${o.status === 'pending' ? '<button class="btn markReady">Marcar realizado</button>' : ''}
            ${o.status !== 'called' ? '<button class="btn ghost callBtn">Llamar</button>' : '<span class="called-badge">Llamado</span>'}
            <button class="btn ghost cancel">Cancelar</button>
          </div>`;

        ordersList.appendChild(row);

        if(o.status === 'pending'){
          row.querySelector('.markReady').addEventListener('click', ()=> markReady(o.id));
        }
        const callBtn = row.querySelector('.callBtn');
        if(callBtn){
          callBtn.addEventListener('click', ()=> callStudent(o.id));
        }
        row.querySelector('.cancel').addEventListener('click', ()=> { if(confirm('Cancelar pedido?')) cancelOrder(o.id); });
      });
    }

    function markReady(id){
      const orders = load(K_ORDERS, []); const o = orders.find(x => x.id === id); if(!o) return;
      o.status = 'realizado'; o.preparedAt = Date.now(); save(K_ORDERS, orders); renderOrders();
      sendMessage({type:'order_update', payload:{id, status:'realizado', preparedAt: o.preparedAt}});
    }
    function callStudent(id){
      const orders = load(K_ORDERS, []); const o = orders.find(x => x.id === id); if(!o) return;
      o.status = 'called'; o.calledAt = Date.now(); save(K_ORDERS, orders); renderOrders();
      sendMessage({type:'order_called', payload:{ id: o.id, token: o.token, studentId: o.studentId }});
      showSystemNotification('Pedido llamado', `${o.token} — ${o.studentName}`);
      toast('Llamado enviado a ' + o.studentName);
    }
    function cancelOrder(id){
      let orders = load(K_ORDERS, []); orders = orders.filter(x => x.id !== id); save(K_PRODUCTS, load(K_PRODUCTS, [])); save(K_ORDERS, orders); renderOrders();
      sendMessage({type:'order_update', payload:{id, status:'cancelled'}});
    }

    callNext.addEventListener('click', ()=> {
      let orders = load(K_ORDERS, []); const next = orders.find(o => o.status === 'pending');
      if(!next){ toast('No hay pedidos pendientes'); return; }
      next.status = 'realizado'; next.preparedAt = Date.now(); save(K_ORDERS, orders); renderOrders();
      sendMessage({type:'order_update', payload:{id: next.id, status:'realizado', preparedAt: next.preparedAt}});
      toast('Preparado ' + next.token);
    });

    clearServed.addEventListener('click', ()=> {
      if(!confirm('Eliminar entregados?')) return;
      let orders = load(K_ORDERS, []); orders = orders.filter(o => o.status !== 'served'); save(K_ORDERS, orders); renderOrders();
    });

    // Products admin
    function renderAdminProducts(){
      const products = load(K_PRODUCTS, []); adminProducts.innerHTML = '';
      if(!products.length){ adminProducts.innerHTML = '<div class="small-muted">Sin productos</div>'; return; }
      products.forEach(p=>{
        const r = document.createElement('div'); r.className = 'order-row';
        r.innerHTML = `<div style="display:flex;gap:10px;align-items:center">
                         <img src="${p.image||''}" style="width:64px;height:48px;object-fit:cover;border-radius:8px" />
                         <div><strong>${p.name}</strong><div class="small-muted">${p.cat} • ${money(p.price)}</div></div>
                       </div>
                       <div style="display:flex;flex-direction:column;gap:6px">
                         <button class="btn editP" data-id="${p.id}">Editar</button>
                         <button class="btn ghost delP" data-id="${p.id}">Borrar</button>
                       </div>`;
        adminProducts.appendChild(r);
        r.querySelector('.editP').addEventListener('click', ()=> startEditProduct(p.id));
        r.querySelector('.delP').addEventListener('click', ()=> {
          if(confirm('Borrar producto?')){ let ps = load(K_PRODUCTS, []); ps = ps.filter(x => x.id !== p.id); save(K_PRODUCTS, ps); renderAdminProducts(); sendMessage({type:'products_updated'}); toast('Producto borrado'); }
        });
      });
    }

    prodForm.addEventListener('submit', async (e)=> {
      e.preventDefault();
      const name = pName.value.trim(); const price = Number(pPrice.value) || 0; const cat = pCat.value;
      let img = ''; if(pImg.files && pImg.files[0]) img = await fileToBase64(pImg.files[0]);
      let products = load(K_PRODUCTS, []);
      if(pId.value){ products = products.map(pp => pp.id === Number(pId.value) ? {...pp, name, price, cat, image: img || pp.image} : pp); }
      else { const nid = Date.now(); products.push({id:nid, name, price, cat, image: img}); }
      save(K_PRODUCTS, products); renderAdminProducts(); renderSiteProducts(); prodForm.reset(); pId.value = ''; sendMessage({type:'products_updated'}); toast('Producto guardado');
    });

    function startEditProduct(id){ const p = load(K_PRODUCTS, []).find(x => x.id === id); if(!p) return; pId.value = p.id; pName.value = p.name; pPrice.value = p.price; pCat.value = p.cat; }
    resetProd.addEventListener('click', ()=> { prodForm.reset(); pId.value = ''; });

    function renderSiteProducts(){ const ps = load(K_PRODUCTS, []); save(K_PRODUCTS, ps); }
    function fileToBase64(file){ return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(file); }); }
    cfgAvg.addEventListener('change', ()=> { const c = load(K_CFG, {cooldownHours:2, avgServiceSec:45}); c.avgServiceSec = Number(cfgAvg.value || 45); save(K_CFG, c); toast('Configuración actualizada'); });

    filterCourse.addEventListener('change', ()=> renderOrders());

    // storage listener fallback
    window.addEventListener('storage', (e) => {
      if(e.key === K_ORDERS) renderOrders();
      if(e.key === K_PRODUCTS) renderAdminProducts();
      if(e.key === K_CFG) cfgAvg.value = load(K_CFG, {avgServiceSec:45}).avgServiceSec;
      if(e.key && e.key.startsWith('kiosco_msg_')) {
        try{ const msg = JSON.parse(e.newValue); if(msg.type === 'order_placed'){ renderOrders(); showSystemNotification('Nuevo pedido', `${msg.payload.token} — ${msg.payload.studentName}`); } }catch(e){}
      }
    });

    renderOrders(); renderAdminProducts();
    showHashPanel('seller'); window.addEventListener('hashchange', ()=> showHashPanel('seller'));
  }

  // Expose some helpers for dev console if needed
  window._kiosco_debug = {
    load, save, fmtDate, keys: {K_PRODUCTS, K_ORDERS, K_STUDENTS, K_CFG}
  };

})();
