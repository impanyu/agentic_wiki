'use client';
import {useUi} from '@/app/i18n/client';
import type {NodeCard,FeaturedRanking} from '@/app/entity-db/pages';
import {NodeGrid,RankingGrid,RecentlyViewed,FollowedTopics} from './explore';

// The front page: the name, then the root of the tree of sets (its top-level nodes).
export function HomePage({nodes=[],popular=[]}:{nodes?:NodeCard[];popular?:FeaturedRanking[]}){
 const {t}=useUi();
 return <div className="rw-home">
  <section className="rw-hero">
   <h1><em>RankWiki</em></h1>
   <p>{t('Rank everything.')}</p>
  </section>
  <FollowedTopics/>
  <NodeGrid nodes={nodes}/>
  <RankingGrid rankings={popular} title={t('Popular rankings')}/>
  <RecentlyViewed/>
 </div>;
}
