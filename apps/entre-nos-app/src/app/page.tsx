'use client'
import './style.css'
import { useRouter } from 'next/navigation'

export default function Home() {
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent<HTMLElement>) => {
    e.preventDefault();
    router.push('/core')
  };

  return (
    <div className='corpo'>
      <div className="container">
        <div className="form_area">
          <p className="title">ENTRAR</p>
          <form onSubmit={handleSubmit}>
            <div className="form_group">
              <label className="sub_title" htmlFor="email">Email</label>
              <input placeholder="Seu email" id="email" className="form_style" type="email"  />
            </div>
            <div className="form_group">
              <label className="sub_title" htmlFor="password">Senha</label>
              <input placeholder="Sua senha" id="password" className="form_style" type="password"  />
            </div>
            <div>
              <button className="btn" type='submit'>ENTRAR</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
