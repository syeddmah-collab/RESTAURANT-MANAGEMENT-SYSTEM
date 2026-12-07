CREATE TABLE `audit_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int,
	`staffId` int,
	`orderId` int,
	`action` varchar(60) NOT NULL,
	`details` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `branches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`city` varchar(80) NOT NULL DEFAULT 'Lahore',
	`address` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `branches_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ingredients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`unit` varchar(30) NOT NULL DEFAULT 'portion',
	`stockQuantity` int NOT NULL DEFAULT 0,
	`reorderThreshold` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ingredients_id` PRIMARY KEY(`id`),
	CONSTRAINT `ingredients_branch_name_uq` UNIQUE(`branchId`,`name`)
);
--> statement-breakpoint
CREATE TABLE `menu_categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`nameUr` varchar(120) NOT NULL,
	`sortOrder` int NOT NULL DEFAULT 0,
	`isActive` boolean NOT NULL DEFAULT true,
	CONSTRAINT `menu_categories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `menu_item_ingredients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`menuItemId` int NOT NULL,
	`ingredientId` int NOT NULL,
	`quantityRequired` int NOT NULL DEFAULT 1,
	CONSTRAINT `menu_item_ingredients_id` PRIMARY KEY(`id`),
	CONSTRAINT `menu_item_ingredient_uq` UNIQUE(`menuItemId`,`ingredientId`)
);
--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int NOT NULL,
	`categoryId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`nameUr` varchar(160) NOT NULL,
	`description` text NOT NULL,
	`descriptionUr` text NOT NULL,
	`price` int NOT NULL,
	`discountPercent` int NOT NULL DEFAULT 0,
	`imagePath` varchar(255) NOT NULL,
	`stockQuantity` int NOT NULL DEFAULT 0,
	`reorderThreshold` int NOT NULL DEFAULT 0,
	`modifiersJson` text NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `menu_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`menuItemId` int,
	`itemName` varchar(120) NOT NULL,
	`unitPrice` int NOT NULL,
	`quantity` int NOT NULL,
	`modifiers` text NOT NULL,
	`specialNotes` text,
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderCode` varchar(32) NOT NULL,
	`branchId` int NOT NULL,
	`tableId` int,
	`serviceType` enum('dine_in','takeaway','delivery') NOT NULL,
	`customerName` varchar(120) NOT NULL,
	`customerPhone` varchar(20) NOT NULL,
	`status` enum('pending','accepted','preparing','ready','served','rejected','cancelled') NOT NULL DEFAULT 'pending',
	`paymentMethod` enum('cash','jazzcash','easypaisa','card') NOT NULL DEFAULT 'cash',
	`paymentStatus` enum('pending','paid','refunded') NOT NULL DEFAULT 'pending',
	`subtotal` int NOT NULL,
	`discountAmount` int NOT NULL DEFAULT 0,
	`total` int NOT NULL,
	`estimatedMinutes` int NOT NULL DEFAULT 15,
	`notes` text,
	`reason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_orderCode_unique` UNIQUE(`orderCode`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`method` enum('cash','jazzcash','easypaisa','card') NOT NULL,
	`amount` int NOT NULL,
	`status` enum('pending','paid','refunded') NOT NULL DEFAULT 'pending',
	`simulated` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ratings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`stars` int NOT NULL,
	`comment` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ratings_id` PRIMARY KEY(`id`),
	CONSTRAINT `ratings_orderId_unique` UNIQUE(`orderId`)
);
--> statement-breakpoint
CREATE TABLE `restaurant_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int NOT NULL,
	`lateOrderMinutes` int NOT NULL DEFAULT 15,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `restaurant_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `restaurant_settings_branchId_unique` UNIQUE(`branchId`)
);
--> statement-breakpoint
CREATE TABLE `restaurant_tables` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int NOT NULL,
	`tableNumber` int NOT NULL,
	`capacity` int NOT NULL DEFAULT 4,
	`status` enum('free','occupied','bill_requested','waiter_called') NOT NULL DEFAULT 'free',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `restaurant_tables_id` PRIMARY KEY(`id`),
	CONSTRAINT `restaurant_tables_branch_table_uq` UNIQUE(`branchId`,`tableNumber`)
);
--> statement-breakpoint
CREATE TABLE `seed_state` (
	`version` varchar(64) NOT NULL,
	`appliedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `seed_state_version` PRIMARY KEY(`version`)
);
--> statement-breakpoint
CREATE TABLE `staff_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int,
	`name` varchar(100) NOT NULL,
	`email` varchar(180) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`role` enum('owner','cashier','kitchen','waiter') NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `staff_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_accounts_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `staff_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`staffId` int NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `staff_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_sessions_tokenHash_unique` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `waiter_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`branchId` int NOT NULL,
	`tableId` int NOT NULL,
	`orderId` int,
	`requestType` enum('need_water','request_bill','clean_table') NOT NULL,
	`status` enum('open','resolved') NOT NULL DEFAULT 'open',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`resolvedAt` timestamp,
	CONSTRAINT `waiter_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_staffId_staff_accounts_id_fk` FOREIGN KEY (`staffId`) REFERENCES `staff_accounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ingredients` ADD CONSTRAINT `ingredients_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `menu_categories` ADD CONSTRAINT `menu_categories_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `menu_item_ingredients` ADD CONSTRAINT `menu_item_ingredients_menuItemId_menu_items_id_fk` FOREIGN KEY (`menuItemId`) REFERENCES `menu_items`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `menu_item_ingredients` ADD CONSTRAINT `menu_item_ingredients_ingredientId_ingredients_id_fk` FOREIGN KEY (`ingredientId`) REFERENCES `ingredients`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `menu_items` ADD CONSTRAINT `menu_items_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `menu_items` ADD CONSTRAINT `menu_items_categoryId_menu_categories_id_fk` FOREIGN KEY (`categoryId`) REFERENCES `menu_categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_menuItemId_menu_items_id_fk` FOREIGN KEY (`menuItemId`) REFERENCES `menu_items`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_tableId_restaurant_tables_id_fk` FOREIGN KEY (`tableId`) REFERENCES `restaurant_tables`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ratings` ADD CONSTRAINT `ratings_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `restaurant_settings` ADD CONSTRAINT `restaurant_settings_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `restaurant_tables` ADD CONSTRAINT `restaurant_tables_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_accounts` ADD CONSTRAINT `staff_accounts_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_sessions` ADD CONSTRAINT `staff_sessions_staffId_staff_accounts_id_fk` FOREIGN KEY (`staffId`) REFERENCES `staff_accounts`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `waiter_requests` ADD CONSTRAINT `waiter_requests_branchId_branches_id_fk` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `waiter_requests` ADD CONSTRAINT `waiter_requests_tableId_restaurant_tables_id_fk` FOREIGN KEY (`tableId`) REFERENCES `restaurant_tables`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `waiter_requests` ADD CONSTRAINT `waiter_requests_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `audit_created_idx` ON `audit_events` (`createdAt`);--> statement-breakpoint
CREATE INDEX `menu_items_branch_active_idx` ON `menu_items` (`branchId`,`isActive`);--> statement-breakpoint
CREATE INDEX `orders_branch_status_idx` ON `orders` (`branchId`,`status`);--> statement-breakpoint
CREATE INDEX `orders_created_idx` ON `orders` (`createdAt`);--> statement-breakpoint
CREATE INDEX `staff_sessions_staff_expiry_idx` ON `staff_sessions` (`staffId`,`expiresAt`);