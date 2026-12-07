
-- =========================================
-- IX CAPITAL - TRADING ACCOUNTS
-- Version: 1.0
-- =========================================

USE mysql_demo;

CREATE TABLE IF NOT EXISTS accounts (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    account_number VARCHAR(24) NOT NULL UNIQUE,

    user_id INT UNSIGNED NOT NULL,

    account_type ENUM('demo', 'real')
        NOT NULL DEFAULT 'demo',

    account_name VARCHAR(100)
        NOT NULL DEFAULT 'Standard',

    currency CHAR(3)
        NOT NULL DEFAULT 'USD',

    balance DECIMAL(20, 8)
        NOT NULL DEFAULT 10000.00000000,

    leverage SMALLINT UNSIGNED
        NOT NULL DEFAULT 100,

    status ENUM('active', 'suspended', 'closed')
        NOT NULL DEFAULT 'active',

    created_at TIMESTAMP
        DEFAULT CURRENT_TIMESTAMP,

    updated_at TIMESTAMP
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_accounts_user (user_id),
    INDEX idx_accounts_status (status),
    INDEX idx_accounts_type (account_type)
);
