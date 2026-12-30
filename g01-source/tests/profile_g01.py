from playwright.sync_api import sync_playwright
import json,time
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
 for admin,width in [(True,1280),(False,375)]:
  p=b.new_page(viewport={'width':width,'height':900});p.set_default_timeout(3000)
  p.on('pageerror',lambda e:print('error',e))
  u=dict(id='00000000-0000-0000-0000-000000000001',is_anonymous=False)
  profile=dict(name='Ana Silva',job='Analista',contexts=[dict(id='1',dept='',role='servidor',section='TI',journeys=['Atender chamados']),dict(id='2',dept='',role='admin' if admin else 'operacional',section='Comunicação',journeys=['Publicar notícia'])])
  def route(r):
   url=r.request.url
   if 'localhost' in url:return r.fulfill(path='docs/'+(url.split('8191/')[1] or 'index.html'))
   if 'supabase.co' not in url:return r.abort()
   if 'token?' in url:data=dict(user=u,access_token='simulado',refresh_token='simulado',expires_in=3600,token_type='bearer')
   elif 'auth/v1/user' in url:data=u
   elif 'rpc/' in url:
    profile.update(r.request.post_data_json.get('p_edit') or {});data=profile
   else:data={'context':dict(name='Ana Silva',admin=admin,state='ready',secs=[]),'directory':dict(users=[],sections=[],units=[],roles=[],departments=[],pending=[]),'layers':[]}[r.request.post_data_json['op']]
   r.fulfill(json=data)
  p.route('**/*',route)
  p.goto('http://localhost:8191')
  p.fill('[name=login]','ana');p.fill('[name=password]','simulado');p.click('button.primary')
  p.wait_for_selector('.welcome')
  p.select_option('.context select','2:')
  assert 'Publicar notícia' in p.inner_text('body')
  p.click('[aria-label=Configurações]')
  assert ('Governança' in p.inner_text('header'))==admin
  p.click('text=Meu perfil')
  p.fill('[name=preferred]','Aninha');p.fill('[name=phone]','43999999999')
  p.set_input_files('input[type=file]','web/vila.webp')
  p.wait_for_selector('.portrait img')
  p.click('text=Salvar alterações');p.wait_for_selector('.mini')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.click('.identity>button');p.wait_for_selector('text=Olá, Aninha!')
  if admin:
   p.click('[aria-label="Minha conta"]');p.click('.choice:has-text("Governança")');p.wait_for_selector('nav')
  print(width,'OK')
  p.close()
