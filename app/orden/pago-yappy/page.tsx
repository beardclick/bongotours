import type { Metadata } from 'next';
import { Header } from '../../ui/header';
import { Footer } from '../../ui/footer';
import { WhatsApp } from '../../ui/whatsapp';
import { YappyReturn } from '../../ui/yappy-return';
export const metadata:Metadata={title:'Verificando pago Yappy',robots:{index:false,follow:false}};
export default function YappyReturnPage(){return <main><Header/><section className="shell section"><YappyReturn/></section><Footer/><WhatsApp/></main>}
