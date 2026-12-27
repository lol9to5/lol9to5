import {sqliteTable,text,integer} from 'drizzle-orm/sqlite-core'
export const accounts=sqliteTable('accounts',{
 id:text().primaryKey(),email:text().notNull(),plan:text().notNull().default(''),extra:integer().notNull().default(0),requested:text().notNull().default(''),slots:integer().notNull().default(0),state:text().notNull().default('New'), roster:text().notNull().default('[]'), created:integer().notNull()
})
export const releases=sqliteTable('releases',{
 id:text().primaryKey(),owner:text().notNull(),title:text().notNull(),artist:text().notNull(),label:text().notNull(),date:text().notNull(),kind:text().notNull(),notes:text().notNull(),status:text().notNull(),feedback:text().notNull().default(''),updated:integer().notNull()
})
export const assets=sqliteTable('assets',{id:text().primaryKey(),rid:text().notNull(),name:text().notNull(),type:text().notNull(),bytes:integer().notNull(),created:integer().notNull()})
export const tickets=sqliteTable('tickets',{id:text().primaryKey(),owner:text().notNull(),subject:text().notNull(),category:text().notNull(),status:text().notNull(),updated:integer().notNull()})
export const messages=sqliteTable('messages',{id:text().primaryKey(),tid:text().notNull(),body:text().notNull(),admin:integer().notNull(),created:integer().notNull()})
export const requestLimits=sqliteTable('request_limits',{
 owner:text().primaryKey(),minute:integer().notNull(),writes:integer().notNull(),
 day:integer().notNull(),bytes:integer().notNull()
})
