const $ = id => document.getElementById(id);
const registering = location.pathname === '/register';
const RULES = [
  ['At least 8 characters', p => p.length >= 8],
  ['One uppercase letter', p => /[A-Z]/.test(p)],
  ['One lowercase letter', p => /[a-z]/.test(p)],
  ['One number', p => /[0-9]/.test(p)]
];

try { document.documentElement.classList.toggle('dark', localStorage.getItem('finwise-theme') === 'dark'); } catch {}
$('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem('finwise-theme', dark ? 'dark' : 'light'); } catch {}
};

document.body.classList.toggle('registering', registering);
$('password').autocomplete = registering ? 'new-password' : 'current-password';
if (registering) {
  document.title = 'Create Account · FinWise';
  $('title').textContent = 'Create an account';
  $('subtitle').textContent = 'Start tracking your money';
  $('submit').textContent = 'Create account';
  $('ask').textContent = 'Already have an account?';
  $('switch').textContent = 'Sign in';
  $('switch').href = '/login';
}

function showRules() {
  const value = $('password').value;
  const met = RULES.filter(([, test]) => test(value)).length;
  $('rules').innerHTML = RULES.map(([label, test]) =>
    `<li class="${test(value) ? 'met' : ''}">${test(value) ? '✓' : '○'} ${label}</li>`).join('');
  $('strength').style.width = met * 25 + '%';
  $('strength').style.background = met < 2 ? '#ef4444' : met < 3 ? '#f59e0b' : '#10b981';
}
$('password').oninput = showRules;
showRules();

document.querySelectorAll('[data-show]').forEach(button => button.onclick = () => {
  const input = $(button.dataset.show);
  input.type = input.type === 'password' ? 'text' : 'password';
  button.textContent = input.type === 'password' ? 'Show' : 'Hide';
});

$('form').onsubmit = async event => {
  event.preventDefault();
  const body = {name: $('name').value, email: $('email').value, password: $('password').value};
  if (!body.email || !body.password) return $('error').textContent = 'Enter your email and password';
  if (registering && body.password !== $('confirm').value) return $('error').textContent = 'Passwords do not match';
  $('error').textContent = '';
  $('submit').disabled = true;
  try {
    const response = await fetch(registering ? '/api/register' : '/api/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body)
    });
    if (response.ok) return location.replace('/');
    $('error').textContent = (await response.json()).error;
  } catch {
    $('error').textContent = 'Could not reach the server';
  }
  $('submit').disabled = false;
};
