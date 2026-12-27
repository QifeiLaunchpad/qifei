import { useTr } from '../i18n'
import { TokenList } from '../TokenList'
export const Explore = () => <div className="page"><h1>{useTr()('Explore', '浏览代币')}</h1><TokenList search /></div>
