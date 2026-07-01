// CPF mask
document.querySelectorAll('[data-cpf]').forEach(input => {
  input.addEventListener('input', () => {
    let v = input.value.replace(/\D/g, '').slice(0, 11);
    if (v.length > 9) v = v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    else if (v.length > 6) v = v.replace(/(\d{3})(\d{3})(\d+)/, '$1.$2.$3');
    else if (v.length > 3) v = v.replace(/(\d{3})(\d+)/, '$1.$2');
    input.value = v;
  });
});

// CPF validation on blur
function validarCPF(cpf) {
  cpf = cpf.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let s = 0, r;
  for (let i = 0; i < 9; i++) s += +cpf[i] * (10 - i);
  r = (s * 10) % 11; if (r >= 10) r = 0;
  if (r !== +cpf[9]) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += +cpf[i] * (11 - i);
  r = (s * 10) % 11; if (r >= 10) r = 0;
  return r === +cpf[10];
}

document.querySelectorAll('[data-cpf]').forEach(input => {
  const err = document.createElement('small');
  err.className = 'error';
  input.after(err);
  input.addEventListener('blur', () => {
    const cpf = input.value.replace(/\D/g, '');
    err.textContent = cpf && !validarCPF(cpf) ? 'CPF inválido' : '';
  });
  input.closest('form')?.addEventListener('submit', e => {
    const cpf = input.value.replace(/\D/g, '');
    if (!validarCPF(cpf)) { err.textContent = 'CPF inválido'; e.preventDefault(); }
    else input.value = cpf; // send raw digits to server
  });
});

// Validação de datas
function mostrarErroData(ancor, msg) {
  let el = ancor.parentElement.querySelector('.error-data');
  if (!el) { el = document.createElement('small'); el.className = 'error error-data'; ancor.after(el); }
  el.textContent = msg;
  ancor.focus();
}
function limparErroData(ancor) {
  const el = ancor.parentElement?.querySelector?.('.error-data');
  if (el) el.textContent = '';
}

// Formulários de atividade: data/hora início e fim
document.querySelectorAll('form').forEach(form => {
  const dataInicio = form.querySelector('[name="data_inicio"]');
  const horaInicio = form.querySelector('[name="hora_inicio"]');
  const dataFim    = form.querySelector('[name="data_fim"]');
  const horaFim    = form.querySelector('[name="hora_fim"]');
  if (!dataInicio || !horaInicio || !dataFim || !horaFim) return;

  const atualizarMin = () => { if (dataInicio.value) dataFim.min = dataInicio.value; };
  dataInicio.addEventListener('change', atualizarMin);
  atualizarMin();

  form.addEventListener('submit', e => {
    const inicio = new Date(`${dataInicio.value}T${horaInicio.value}`);
    const fim    = new Date(`${dataFim.value}T${horaFim.value}`);
    if (fim <= inicio) {
      e.preventDefault();
      mostrarErroData(horaFim, 'Data/hora fim deve ser posterior ao início');
    } else {
      limparErroData(horaFim);
    }
  });
});

// Formulários de evento: só datas (sem hora)
const hoje = new Date().toISOString().slice(0, 10);
document.querySelectorAll('form').forEach(form => {
  const dataInicio = form.querySelector('[name="data_inicio"]');
  const dataFim    = form.querySelector('[name="data_fim"]');
  const horaInicio = form.querySelector('[name="hora_inicio"]');
  if (!dataInicio || !dataFim || horaInicio) return; // pula se tem hora (tratado acima)

  dataInicio.min = hoje;

  dataInicio.addEventListener('change', () => { if (dataInicio.value) dataFim.min = dataInicio.value; });

  form.addEventListener('submit', e => {
    if (dataFim.value < dataInicio.value) {
      e.preventDefault();
      mostrarErroData(dataFim, 'Data fim deve ser posterior ao início');
    } else {
      limparErroData(dataFim);
    }
  });
});

// Ao selecionar evento+local, restringe datas da atividade ao período do evento
const evLocalSelect = document.querySelector('[name="evento_local"]');
if (evLocalSelect) {
  const form       = evLocalSelect.closest('form');
  const dataInicio = form.querySelector('[name="data_inicio"]');
  const dataFim    = form.querySelector('[name="data_fim"]');

  const restringir = () => {
    const opt = evLocalSelect.selectedOptions[0];
    if (!opt?.dataset.inicio) return;
    dataInicio.min = opt.dataset.inicio; dataInicio.max = opt.dataset.fim;
    dataFim.min    = opt.dataset.inicio; dataFim.max    = opt.dataset.fim;
  };
  evLocalSelect.addEventListener('change', restringir);
  restringir();
}
