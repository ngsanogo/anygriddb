# Sample database seed sources

Downloaded on demand by `scripts/lab/fetch-seeds.sh`, each from its
publisher, at the pin below. None is committed, and none is shipped with
AnyGridDB: each stays under its publisher's terms, which whoever
downloads it accepts. A license is named only where the publisher's own
file states it; "not verified" means this project found no statement it
can cite, not that there is none.

| Dataset            | Upstream                                                 | Version / pin                                         | License                                                              |
| ------------------ | -------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| Chinook            | https://github.com/lerocha/chinook-database              | v1.4.5                                                | MIT                                                                  |
| Northwind          | https://github.com/harryho/db-samples                    | commit 9bd103f                                        | License not verified: downloaded on demand, never committed or shipped |
| Sakila             | https://downloads.mysql.com/docs/sakila-db.tar.gz        | current MySQL docs package                            | New BSD license                                                      |
| Pagila             | https://github.com/devrimgunduz/pagila                   | pagila-v3.1.0                                         | MIT                                                                  |
| AdventureWorks     | https://github.com/microsoft/sql-server-samples          | AdventureWorks2022.bak                                | License not verified: downloaded on demand, never committed or shipped |
| DVD Rental         | https://github.com/neondatabase-labs/postgres-sample-dbs | commit 3da79f6                                        | License not verified: downloaded on demand, never committed or shipped |
| World              | https://downloads.mysql.com/docs/world-db.zip            | current MySQL docs package                            | License not verified: downloaded on demand, never committed or shipped |
| Employees          | https://github.com/datacharmer/test_db                   | v1.0.7                                                | CC BY-SA 3.0 Unported                                                |
| WideWorldImporters | https://github.com/microsoft/sql-server-samples          | wide-world-importers-v1.0, OLTP and warehouse backups | License not verified: downloaded on demand, never committed or shipped |

Where each statement comes from, read on 2026-12-11:

- **Chinook**: the MIT permission notice in `LICENSE.md` at the pin,
  Copyright (c) 2008-2024 Luis Rocha.
- **Northwind**: the repository carries no license file at the pin and
  its README names none.
- **Sakila**: MySQL's documentation of Sakila says that
  `sakila-schema.sql` and `sakila-data.sql` are "licensed under the New
  BSD license".
- **Pagila**: the MIT permission notice in `LICENSE.txt` at the pin,
  Copyright (c) Devrim Gündüz.
- **AdventureWorks**, **WideWorldImporters**: the repository's
  `license.txt` is the MIT License for "Microsoft SQL Server Sample
  Code"; it does not name the database backups published with its
  releases.
- **DVD Rental**: the repository's MIT license covers its own scripts,
  its README says, each database keeping its own terms; it names none
  for this one.
- **World**: MySQL's documentation says its data is "Copyright Statistics
  Finland"; no license for it was found there.
- **Employees**: `README.md` at the pin says "Creative Commons
  Attribution-Share Alike 3.0 Unported License", a license for content,
  which is not on the OSI's list.

`scripts/lab/fetch-seeds.sh` downloads them and checks each SHA-256. It
derives the MySQL Northwind with a one-line primary-key fix, so that
`OrderDetail.orderId` can reference `SalesOrder.orderId` under InnoDB, and
the MariaDB one with `utf8mb4_unicode_ci` in place of MySQL's
`utf8mb4_0900_ai_ci`.
