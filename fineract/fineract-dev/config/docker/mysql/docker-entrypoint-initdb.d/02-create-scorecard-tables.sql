-- This script creates the scorecard feature tables for loan products
-- It will run automatically when MariaDB container starts for the first time
-- For existing databases, you may need to run this manually or restart the container

USE fineract_default;

-- Create m_product_loan_scorecard_feature table if not exists
CREATE TABLE IF NOT EXISTS m_product_loan_scorecard_feature (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_loan_id BIGINT NOT NULL,
    scorecard_feature_id BIGINT NOT NULL,
    weightage DECIMAL(6,5) NOT NULL,
    green_min INT NOT NULL,
    green_max INT NOT NULL,
    amber_min INT NOT NULL,
    amber_max INT NOT NULL,
    red_min INT NOT NULL,
    red_max INT NOT NULL,
    CONSTRAINT FK_loan_scorecard_product_loan 
        FOREIGN KEY (product_loan_id) REFERENCES m_product_loan(id),
    CONSTRAINT FK_loan_scorecard_feature 
        FOREIGN KEY (scorecard_feature_id) REFERENCES m_credit_scorecard_feature(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create m_scorecard_feature_criteria table if not exists
CREATE TABLE IF NOT EXISTS m_scorecard_feature_criteria (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_loan_scorecard_feature_id BIGINT NOT NULL,
    criteria VARCHAR(255) NOT NULL,
    score DECIMAL(19,6) NOT NULL,
    CONSTRAINT FK_scorecard_criteria_feature 
        FOREIGN KEY (product_loan_scorecard_feature_id) REFERENCES m_product_loan_scorecard_feature(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

